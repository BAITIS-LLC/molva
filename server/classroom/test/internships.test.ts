import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession, hashPassword, uuid } from "../src/auth";
import { serverIdentity } from "../src/classerver";
import { defenseState, eligibility, buildInternship, progressOf, submitWork, reviewWork, type Enrollment, type Internship } from "../src/internships";
import { playQuiz } from "./quiz-helper";
import { buildSnapshot, newReport, reportHash, signReport, verifyReport } from "../src/internship-reports";

const stores = makeStores();
let server: Server, base = "";
const tok: Record<string, string> = {}; const uid: Record<string, string> = {};
const call = (who: string) => async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, { method, headers: { "content-type": "application/json", ...(who ? { authorization: `Bearer ${tok[who]}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, body: (await r.json()) as any };
};
const mk = (key: string, birthYear = 1995, role?: "sponsor" | "platform_admin") => {
  if (birthYear === 0) {
    // Roster-shaped account: birth year 0 is not a self-registration.
    const id = uuid();
    stores.store.putUser({
      id, regionCode: "in", email: `${key}@example.com`, displayName: key, birthYear: 0, birthMonth: null,
      locale: "en", createdVia: "school", passwordHash: hashPassword("pw-123456"), status: "active", createdAt: Date.now(),
    });
    stores.store.putRole({ userId: id, kind: "student", scope: {} });
    tok[key] = issueSession(stores.store, stores.store.userById(id)!, "in", stores.schools).token;
    uid[key] = id;
    return;
  }
  const u = register(stores.store, { region: "in", email: `${key}@example.com`, displayName: key, password: "pw-123456", birthYear });
  if (role) stores.store.putRole({ userId: u.id, kind: role, scope: {} });
  tok[key] = issueSession(stores.store, u, "in", stores.schools).token; uid[key] = u.id;
};

const spec = {
  title: "Junior product engineer", companyName: "AfroWave Pay", brief: "Build a small payments dashboard.",
  stages: [
    { title: "Week 1: setup", dueDays: 7, prize: "Sticker pack", tasks: [
      { title: "Read the brief and plan", criteria: [{ text: "Plan has milestones" }], submit: ["text"] },
      { title: "Repo link", submit: ["link"] } ] },
    { title: "Week 2: build", dueDays: 14, prize: "Hoodie", tasks: [{ title: "Dashboard prototype", criteria: [{ text: "Works" }, { text: "Readable" }] }] },
  ],
  defense: { bossName: "The Acceptance Wyrm", passPct: 70, questions: [
    { prompt: "What does idempotent mean?", options: ["Repeatable without change", "Fast", "Encrypted"], correctIndex: 0 },
    { prompt: "Which status is a client error?", options: ["200", "404", "503"], correctIndex: 1 },
  ] },
  rewards: { cardTitle: "AfroWave Pay: Junior engineer", prizes: ["Interview"] },
};
let internshipId = "", enrollmentId = "";
let taskIds: string[] = [];

beforeAll(async () => {
  mk("company", 1980, "sponsor"); mk("curator"); mk("intern"); mk("intern2"); mk("kid", 0); mk("stranger", 1990, "sponsor");
  server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", () => r()));
  const a = server.address(); base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });

describe("internship API: from company to accepted result", () => {
  it("only a sponsor or admin creates one; bad input is refused; a draft is not listed", async () => {
    expect((await call("intern")("POST", "/internships", spec)).status).toBe(403);
    expect((await call("company")("POST", "/internships", { ...spec, stages: [] })).status).toBe(400);
    const c = await call("company")("POST", "/internships", spec);
    expect(c.status).toBe(201);
    internshipId = c.body.internship.id;
    taskIds = c.body.internship.stages.flatMap((s: any) => s.tasks.map((t: any) => t.id));
    expect((await call("intern")("GET", "/internships")).body.open).toHaveLength(0);
    // a draft is the company's own: to anyone else it does not exist
    expect((await call("intern")("POST", `/internships/${internshipId}/enroll`)).status).toBe(404);
    expect((await call("intern")("GET", `/internships/${internshipId}`)).status).toBe(404);
    // cannot publish without defense questions
    const bare = await call("company")("POST", "/internships", { ...spec, defense: { questions: [] } });
    expect((await call("company")("POST", `/internships/${bare.body.internship.id}/publish`)).status).toBe(409);
  });

  it("publish; learners see a summary without defense answers; a stranger cannot manage it", async () => {
    expect((await call("stranger")("POST", `/internships/${internshipId}/publish`)).status).toBe(404);
    expect((await call("company")("POST", `/internships/${internshipId}/publish`)).status).toBe(200);
    expect((await call("stranger")("POST", `/internships/${internshipId}/close`)).status).toBe(403);
    const list = (await call("intern")("GET", "/internships")).body.open;
    expect(list).toHaveLength(1);
    expect(list[0].eligibility).toEqual({ ok: true });
    expect(JSON.stringify(list)).not.toContain("correctIndex");
    const one = (await call("intern")("GET", `/internships/${internshipId}`)).body.internship;
    expect(JSON.stringify(one)).not.toContain("correctIndex");
    // the owner sees everything, including the keys they wrote
    expect(JSON.stringify((await call("company")("GET", `/internships/${internshipId}`)).body)).toContain("correctIndex");
    // add a curator
    expect((await call("company")("POST", `/internships/${internshipId}/curators`, { userId: uid.curator })).status).toBe(200);
  });

  it("only adults can join (a roster learner without a birth date cannot)", async () => {
    expect((await call("kid")("POST", `/internships/${internshipId}/enroll`)).body.error).toBe("ADULTS_ONLY");
    const e = await call("intern")("POST", `/internships/${internshipId}/enroll`);
    expect(e.status).toBe(201);
    enrollmentId = e.body.enrollment.id;
    expect((await call("intern")("POST", `/internships/${internshipId}/enroll`)).status).toBe(200); // idempotent
  });

  it("stages open one by one; locked stage tasks are hidden and cannot be submitted", async () => {
    const v = (await call("intern")("GET", `/me/internships/${enrollmentId}`)).body;
    expect(v.progress.stages[0].open).toBe(true);
    expect(v.progress.stages[1].open).toBe(false);
    expect(v.progress.stages[1].tasks).toEqual([]);
    expect(JSON.stringify(v)).not.toContain("correctIndex");
    expect(v.defense).toMatchObject({ open: false, reason: "STAGES_NOT_DONE" });
    expect((await call("intern")("POST", `/me/internships/${enrollmentId}/tasks/${taskIds[2]}/submit`, { kind: "text", content: "x" })).body.error).toBe("STAGE_LOCKED");
    // another learner cannot see this enrolment
    expect((await call("intern2")("GET", `/me/internships/${enrollmentId}`)).status).toBe(404);
  });

  it("submission rules: kind, empty, link scheme, one version waiting at a time", async () => {
    const s = (body: unknown, t = taskIds[0]!) => call("intern")("POST", `/me/internships/${enrollmentId}/tasks/${t}/submit`, body);
    expect((await s({ kind: "link", content: "https://x.dev" })).body.error).toBe("BAD_KIND"); // task 1 takes text only
    expect((await s({ kind: "text", content: "  " })).body.error).toBe("EMPTY");
    expect((await s({ kind: "text", content: "y".repeat(5001) })).body.error).toBe("TOO_LONG");
    expect((await call("intern")("POST", `/me/internships/${enrollmentId}/tasks/${taskIds[1]}/submit`, { kind: "link", content: "javascript:alert(1)" })).body.error).toBe("BAD_LINK");
    const ok = await s({ kind: "text", content: "Plan: week 1 setup, week 2 build", note: "first try" });
    expect(ok.status).toBe(201);
    expect(ok.body.submission.version).toBe(1);
    expect((await s({ kind: "text", content: "again" })).body.error).toBe("WAITING_FOR_REVIEW");
  });

  it("the curator asks for changes (comment required), the learner resubmits as version 2, the curator accepts", async () => {
    const queue = (await call("curator")("GET", `/internships/${internshipId}/review`)).body.interns[0];
    expect(queue.pending).toHaveLength(1);
    const sid = queue.pending[0].id;
    expect((await call("intern")("POST", `/internships/${internshipId}/submissions/${sid}/review`, { status: "accepted" })).status).toBe(403);
    expect((await call("curator")("POST", `/internships/${internshipId}/submissions/${sid}/review`, { status: "needs_changes" })).body.error).toBe("COMMENT_REQUIRED");
    const rv = await call("curator")("POST", `/internships/${internshipId}/submissions/${sid}/review`, { status: "needs_changes", comment: "Add milestones with dates", criteria: { c1: false } });
    expect(rv.body.submission.status).toBe("needs_changes");
    expect((await call("curator")("POST", `/internships/${internshipId}/submissions/${sid}/review`, { status: "accepted" })).body.error).toBe("ALREADY_REVIEWED");
    const v2 = await call("intern")("POST", `/me/internships/${enrollmentId}/tasks/${taskIds[0]}/submit`, { kind: "text", content: "Plan with dates: 1 Mon, 5 Fri" });
    expect(v2.body.submission.version).toBe(2);
    const sid2 = v2.body.submission.id;
    expect((await call("curator")("POST", `/internships/${internshipId}/submissions/${sid}/review`, { status: "accepted" })).status).toBe(409); // old version
    expect((await call("curator")("POST", `/internships/${internshipId}/submissions/${sid2}/review`, { status: "accepted", criteria: { c1: true } })).status).toBe(200);
    expect((await call("intern")("POST", `/me/internships/${enrollmentId}/tasks/${taskIds[0]}/submit`, { kind: "text", content: "more" })).body.error).toBe("ALREADY_ACCEPTED");
  });

  it("a private task is visible only to its learner and blocks only them", async () => {
    mk("late", 1991);
    await call("late")("POST", `/internships/${internshipId}/enroll`);
    const lateEn = (await call("late")("GET", "/me/internships")).body.enrollments[0].enrollmentId;
    const pt = await call("curator")("POST", `/internships/${internshipId}/private-tasks`, { userId: uid.intern, stageId: "st1", title: "Extra: write a test plan", criteria: [{ text: "Covers errors" }] });
    expect(pt.status).toBe(201);
    expect(pt.body.task).toMatchObject({ scope: "private", assigneeId: uid.intern });
    const mine = (await call("intern")("GET", `/me/internships/${enrollmentId}`)).body.progress.stages[0].tasks;
    expect(mine.map((t: any) => t.title)).toContain("Extra: write a test plan");
    const theirs = (await call("late")("GET", `/me/internships/${lateEn}`)).body.progress.stages[0].tasks;
    expect(theirs.map((t: any) => t.title)).not.toContain("Extra: write a test plan");
    expect((await call("late")("POST", `/me/internships/${lateEn}/tasks/${pt.body.task.id}/submit`, { kind: "text", content: "x" })).status).toBe(404);
    expect((await call("intern")("POST", `/internships/${internshipId}/private-tasks`, { userId: uid.intern, stageId: "st1", title: "x" })).status).toBe(403);
  });

  it("finish all stages → the defense boss opens; it is graded on the server; a fail waits; a pass still needs the curator", async () => {
    const intern = call("intern"), cur = call("curator");
    const subAndAccept = async (taskId: string, body: any) => {
      const s = await intern("POST", `/me/internships/${enrollmentId}/tasks/${taskId}/submit`, body);
      expect(s.status).toBe(201);
      expect((await cur("POST", `/internships/${internshipId}/submissions/${s.body.submission.id}/review`, { status: "accepted" })).status).toBe(200);
    };
    const priv = (await intern("GET", `/me/internships/${enrollmentId}`)).body.progress.stages[0].tasks.find((t: any) => t.scope === "private");
    await subAndAccept(taskIds[1]!, { kind: "link", content: "https://github.com/me/repo" });
    expect((await intern("GET", `/me/internships/${enrollmentId}`)).body.defense.reason).toBe("STAGES_NOT_DONE"); // the private task still blocks
    await subAndAccept(priv.id, { kind: "text", content: "Test plan: errors, retries" });
    const v = (await intern("GET", `/me/internships/${enrollmentId}`)).body;
    expect(v.progress.stages[1].open).toBe(true);
    await subAndAccept(taskIds[2]!, { kind: "link", content: "https://demo.example.com" });
    expect((await intern("GET", `/me/internships/${enrollmentId}`)).body.defense.open).toBe(true);

    // the fight: keys never reach the learner; a wrong run fails and starts the wait
    const fail = await playQuiz(intern, stores.quizzes, { kind: "internship_defense", ref: enrollmentId }, 0);
    expect(JSON.stringify(fail.start.body)).not.toMatch(/correct/);
    expect(fail.finish!.body).toMatchObject({ passed: false });
    expect((await intern("POST", "/quiz/start", { kind: "internship_defense", ref: enrollmentId })).body.error).toBe("COOLDOWN");
    // someone else's enrolment cannot be fought
    expect((await call("intern2")("POST", "/quiz/start", { kind: "internship_defense", ref: enrollmentId })).status).toBe(404);
    // after the wait, a real win
    const age = () => { // the 5-minute wait, passed: on the enrolment and on the finished attempts
      const en = stores.internships.enrollment(enrollmentId)!;
      stores.internships.putEnrollment({ ...en, defense: { ...en.defense, lastFailedAt: Date.now() - 6 * 60_000 } });
      for (const q of stores.quizzes.ofUser(uid.intern!)) if (q.kind === "internship_defense" && q.finishedAt) q.finishedAt -= 6 * 60_000;
    };
    age();
    // a peek-and-abandon try is a lost fight: answering does not say right or wrong, and leaving starts the wait
    const peek = await intern("POST", "/quiz/start", { kind: "internship_defense", ref: enrollmentId });
    const a1 = await intern("POST", `/quiz/${peek.body.sessionId}/answer`, { questionId: peek.body.questions[0].id, index: 0 });
    expect(a1.status).toBe(200);
    expect(a1.body).toEqual({ answered: 1, total: 2 });
    const again = await intern("POST", "/quiz/start", { kind: "internship_defense", ref: enrollmentId });
    expect(again.body.error).toBe("COOLDOWN");
    expect(stores.internships.enrollment(enrollmentId)!.defense.lastFailedAt).not.toBeNull();
    age();
    // opening a fight and leaving it without answering costs nothing: the next start replaces it
    const idle = await intern("POST", "/quiz/start", { kind: "internship_defense", ref: enrollmentId });
    expect(idle.status).toBe(201);
    const win = await playQuiz(intern, stores.quizzes, { kind: "internship_defense", ref: enrollmentId });
    expect(win.finish!.body).toMatchObject({ passed: true, status: "defense_passed" });
    expect((await intern("GET", `/me/internships/${enrollmentId}`)).body.defense.reason).toBe("WAITING_FOR_ACCEPTANCE");
    // the learner cannot accept themselves; the curator can
    expect((await intern("POST", `/internships/${internshipId}/enrollments/${enrollmentId}/accept`)).status).toBe(403);
    const acc = await cur("POST", `/internships/${internshipId}/enrollments/${enrollmentId}/accept`);
    expect(acc.status).toBe(200);
    expect(acc.body.enrollment.status).toBe("completed");
    expect(acc.body.card.title).toBe("AfroWave Pay: Junior engineer");
    expect(acc.body.prizes).toEqual(["Interview"]);
    expect((await cur("POST", `/internships/${internshipId}/enrollments/${enrollmentId}/accept`)).status).toBe(409);
  });

  it("adults only means 18 by year AND month (a missing month reads as December)", () => {
    const i = buildInternship("o", spec) as Internship;
    const nov2026 = new Date(Date.UTC(2026, 10, 9));
    expect(eligibility(i, { birthYear: 2008, birthMonth: 12 }, null, nov2026)).toMatchObject({ ok: false, reason: "ADULTS_ONLY" });
    expect(eligibility(i, { birthYear: 2008 }, null, nov2026)).toMatchObject({ ok: false, reason: "ADULTS_ONLY" });
    expect(eligibility(i, { birthYear: 2008, birthMonth: 1 }, null, nov2026)).toEqual({ ok: true });
  });

  it("a late finish of a boss fight cannot undo the result or change it", async () => {
    // a fresh intern reaches the boss, starts the fight; the curator then adds a required task
    mk("lateboss", 1994);
    const intern = call("lateboss"), cur = call("company");
    const eid = (await intern("POST", `/internships/${internshipId}/enroll`)).body.enrollment.id;
    for (const tid of taskIds) {
      const s = await intern("POST", `/me/internships/${eid}/tasks/${tid}/submit`, { kind: tid === taskIds[1] ? "link" : "text", content: tid === taskIds[1] ? "https://x.example" : "done" });
      await cur("POST", `/internships/${internshipId}/submissions/${s.body.submission.id}/review`, { status: "accepted" });
    }
    const stage = (await cur("GET", `/internships/${internshipId}`)).body.internship.stages[0];
    const s = await intern("POST", "/quiz/start", { kind: "internship_defense", ref: eid });
    expect(s.status).toBe(201);
    await cur("POST", `/internships/${internshipId}/private-tasks`, { userId: uid.lateboss, stageId: stage.id, title: "One more thing" });
    const sess = stores.quizzes.get(s.body.sessionId)!;
    for (const it of sess.items) { sess.lastAt -= 2000; await intern("POST", `/quiz/${sess.id}/answer`, { questionId: it.id, index: it.perm.indexOf(it.correctIndex) }); }
    const fin = await intern("POST", `/quiz/${sess.id}/finish`, {});
    expect(fin.body).toMatchObject({ passed: false, counted: false, status: "active" });
    expect(stores.internships.enrollment(eid)!.status).toBe("active");
    // a fight that did not count is not a lost one: once the new task is accepted, the boss is open right away
    const priv = (await intern("GET", `/me/internships/${eid}`)).body.progress.stages[0].tasks.find((t: any) => t.scope === "private");
    const ps = await intern("POST", `/me/internships/${eid}/tasks/${priv.id}/submit`, { kind: "text", content: "done" });
    await cur("POST", `/internships/${internshipId}/submissions/${ps.body.submission.id}/review`, { status: "accepted" });
    const s2 = await intern("POST", "/quiz/start", { kind: "internship_defense", ref: eid });
    expect(s2.status).toBe(201);
    // a refused start leaves an open fight alone: answer one, the curator adds a task, a new start is refused and costs nothing
    await intern("POST", `/quiz/${s2.body.sessionId}/answer`, { questionId: s2.body.questions[0].id, index: 0 });
    await cur("POST", `/internships/${internshipId}/private-tasks`, { userId: uid.lateboss, stageId: stage.id, title: "And another" });
    const before = stores.internships.enrollment(eid)!.defense;
    expect((await intern("POST", "/quiz/start", { kind: "internship_defense", ref: eid })).body.error).toBe("STAGES_NOT_DONE");
    expect(stores.internships.enrollment(eid)!.defense).toEqual(before);
  });

  it("repeated task ids get fresh ones", () => {
    const i = buildInternship("o", { ...spec, stages: [{ title: "A", tasks: [{ id: "t", title: "x" }, { id: "t", title: "y" }] }, { title: "B", tasks: [{ id: "t", title: "z" }] }] }) as Internship;
    const ids = i.stages.flatMap((st) => st.tasks.map((t) => t.id));
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toBe("t");
  });

  it("the curator's name is part of the signature", () => {
    const i = buildInternship("o", spec) as Internship;
    const en: Enrollment = { id: "e1", internshipId: i.id, userId: "u", startedAt: 0, status: "completed", defense: { attempts: 1, lastFailedAt: null, passedAt: 1, scorePct: 100 }, acceptedBy: "c", completedAt: 2 };
    const snapshot = buildSnapshot(i, en, [], "Priya", 10);
    const base = { ...newReport(en, "short_summary", { summary: "x".repeat(30) }), snapshot, version: 1, status: "signed" as const };
    const hash = reportHash(base.formId, base.sections, snapshot, 1);
    const r = { ...base, hash, signature: signReport({ ...base, hash }, "c", "Anna Curator") };
    expect(verifyReport(r)).toEqual({ valid: true });
    expect(verifyReport({ ...r, signature: { ...r.signature, signedByName: "Someone Important" } }).valid).toBe(false);
  });

  it("only the school (its admin) or a platform admin can name a school as the audience", async () => {
    const school = { ...spec, audience: { kind: "school", schoolId: "s1", minAge: 16 } };
    expect((await call("company")("POST", "/internships", school)).body.error).toBe("SCHOOL_CONSENT_REQUIRED");
    mk("s1admin", 1980, "sponsor"); stores.store.putRole({ userId: uid.s1admin!, kind: "school_admin", scope: { schoolId: "s1" } } as any);
    expect((await call("s1admin")("POST", "/internships", school)).status).toBe(201);
    expect((await call("s1admin")("POST", "/internships", { ...school, audience: { kind: "school", schoolId: "s2", minAge: 16 } })).status).toBe(403);
    // and a draft cannot be switched to someone else's school later
    const d = await call("company")("POST", "/internships", spec);
    expect((await call("company")("PUT", `/internships/${d.body.internship.id}`, school)).status).toBe(403);
  });

  it("no personal tasks once the intern has beaten the boss or finished", async () => {
    const stage = (await call("company")("GET", `/internships/${internshipId}`)).body.internship.stages[0];
    // "intern" was accepted above (completed)
    expect((await call("company")("POST", `/internships/${internshipId}/private-tasks`, { userId: uid.intern, stageId: stage.id, title: "Late extra" })).body.error).toBe("NOT_ACTIVE");
  });

  it("a school-only internship accepts only that school's roster learners of the right age", () => {
    const i = buildInternship("o", { ...spec, audience: { kind: "school", schoolId: "s1", minAge: 16 } }) as Internship;
    expect(eligibility(i, { birthYear: 0 }, { schoolId: "s1", ageBand: 16 })).toEqual({ ok: true });
    expect(eligibility(i, { birthYear: 0 }, { schoolId: "s1", ageBand: 14 })).toMatchObject({ ok: false, reason: "TOO_YOUNG" });
    expect(eligibility(i, { birthYear: 0 }, { schoolId: "s2", ageBand: 17 })).toMatchObject({ ok: false, reason: "WRONG_SCHOOL" });
    expect(eligibility(i, { birthYear: 1990 }, null)).toMatchObject({ ok: false, reason: "WRONG_SCHOOL" });
  });
});

describe("internship chat", () => {
  let iid = "", eid = "";
  beforeAll(async () => {
    mk("chatco", 1980, "sponsor"); mk("chatter", 1992); mk("outsider", 1993); mk("modadmin", 1985, "platform_admin");
    const c = await call("chatco")("POST", "/internships", spec); iid = c.body.internship.id;
    await call("chatco")("POST", `/internships/${iid}/publish`);
    eid = (await call("chatter")("POST", `/internships/${iid}/enroll`)).body.enrollment.id;
  });
  it("only the intern and the curators can read or write; the other side sees delivered messages", async () => {
    expect((await call("outsider")("GET", `/me/internships/${eid}/messages`)).status).toBe(404);
    expect((await call("outsider")("GET", `/internships/${iid}/enrollments/${eid}/messages`)).status).toBe(403);
    expect((await call("chatter")("POST", `/me/internships/${eid}/messages`, { body: "Hi, where do I start?" })).status).toBe(201);
    const fromCurator = await call("chatco")("POST", `/internships/${iid}/enrollments/${eid}/messages`, { body: "Start with the brief; link: https://example.com/brief" });
    expect(fromCurator.status).toBe(201);
    expect(fromCurator.body.message.body).toContain("https://example.com/brief"); // links are normal at work
    const seen = (await call("chatter")("GET", `/me/internships/${eid}/messages`)).body.messages;
    expect(seen.map((m: any) => m.body)).toHaveLength(2);
  });
  it("empty, too long and over-rate messages are refused", async () => {
    const send = (body: unknown) => call("chatter")("POST", `/me/internships/${eid}/messages`, { body });
    expect((await send("   ")).body.error).toBe("EMPTY");
    expect((await send("x".repeat(1001))).body.error).toBe("TOO_LONG");
    let last = 0;
    for (let i = 0; i < 45 && last !== 429; i++) last = (await send(`msg ${i}`)).status;
    expect(last).toBe(429);
  });
  it("a held message is visible to its author only; an admin releases or rejects it; reports surface to the admin", async () => {
    mk("chatter2", 1994); mk("chatter3", 1995);
    const e2 = (await call("chatter2")("POST", `/internships/${iid}/enroll`)).body.enrollment.id;
    const held = await call("chatter2")("POST", `/me/internships/${e2}/messages`, { body: "I will kill you if you reject my work" });
    expect(held.body.held).toBe(true);
    expect((await call("chatter2")("GET", `/me/internships/${e2}/messages`)).body.messages[0].held).toBe(true);
    expect((await call("chatco")("GET", `/internships/${iid}/enrollments/${e2}/messages`)).body.messages).toHaveLength(0);
    expect((await call("chatco")("GET", "/internships/messages/attention")).status).toBe(403);
    const att = (await call("modadmin")("GET", "/internships/messages/attention")).body.messages;
    const mine = att.find((m: any) => m.enrollmentId === e2);
    expect(mine.status).toBe("held");
    expect((await call("modadmin")("POST", `/internships/messages/${mine.id}/moderate`, { action: "release" })).status).toBe(200);
    expect((await call("chatco")("GET", `/internships/${iid}/enrollments/${e2}/messages`)).body.messages).toHaveLength(1);
    // report a normal message
    const ok = await call("chatter2")("POST", `/me/internships/${e2}/messages`, { body: "Thanks!" });
    expect((await call("chatco")("POST", `/internships/${iid}/enrollments/${e2}/messages/${ok.body.message.id}/report`)).body.reported).toBe(true);
    expect((await call("modadmin")("GET", "/internships/messages/attention")).body.messages.some((m: any) => m.id === ok.body.message.id && m.reported)).toBe(true);
    // self-harm words are never hidden from the curator; they are flagged for the admin
    const sh = await call("chatter2")("POST", `/me/internships/${e2}/messages`, { body: "I want to end my life" });
    expect(sh.body.held).toBe(false);
    expect((await call("modadmin")("GET", "/internships/messages/attention")).body.messages.some((m: any) => m.flags.includes("self_harm"))).toBe(true);
  });
  it("no chat on a school (minors) internship", async () => {
    const c = await call("modadmin")("POST", "/internships", { ...spec, audience: { kind: "school", schoolId: "s1", minAge: 16 } });
    const r = await call("modadmin")("GET", `/internships/${c.body.internship.id}/enrollments/nobody/messages`);
    expect(r.status).toBe(404); // no such enrolment; the rule itself is unit-tested below
  });
  it("the chat closes when the internship is completed", async () => {
    const e3 = stores.internships.enrollment(eid)!;
    stores.internships.putEnrollment({ ...e3, status: "completed" });
    expect((await call("chatter")("POST", `/me/internships/${eid}/messages`, { body: "one more thing" })).status).toBe(409);
    expect((await call("chatter")("GET", `/me/internships/${eid}/messages`)).body.closed).toBe(true);
  });
});

describe("internship report: form → curator signature → public check", () => {
  let iid = "", eid = "", tid: string[] = [];
  const text = (n: number) => "word ".repeat(n).trim();
  beforeAll(async () => {
    mk("repco", 1980, "sponsor"); mk("repintern", 1996); mk("repother", 1997);
    const c = await call("repco")("POST", "/internships", { ...spec, stages: [spec.stages[0]] }); iid = c.body.internship.id;
    tid = c.body.internship.stages[0].tasks.map((t: any) => t.id);
    await call("repco")("POST", `/internships/${iid}/publish`);
    eid = (await call("repintern")("POST", `/internships/${iid}/enroll`)).body.enrollment.id;
  });
  const put = (body: unknown, who = "repintern") => call(who)("PUT", `/me/internships/${eid}/report`, body);
  it("forms are listed; a draft saves only the form's own sections; numbers and lengths are checked", async () => {
    const g = (await call("repintern")("GET", `/me/internships/${eid}/report`)).body;
    expect(g.forms.map((f: any) => f.id)).toContain("practice_report");
    expect(g.report).toBeNull();
    expect(g.canSubmit).toBe(false); // stages are not done yet
    expect((await put({ formId: "nope", sections: {} })).body.error).toBe("UNKNOWN_FORM");
    expect((await put({ formId: "practice_report", sections: { hours: "-5" } })).body.error).toBe("BAD_NUMBER");
    expect((await put({ formId: "practice_report", sections: { goals: "x".repeat(4001) } })).body.error).toBe("TOO_LONG");
    const ok = await put({ formId: "practice_report", sections: { goals: text(6), hours: "120.46", period: "1 Jan – 31 Dec", evil: "<script>" } });
    expect(ok.body.report.sections).toEqual({ goals: text(6), hours: "120.5" }); // unknown / auto sections dropped
    expect(ok.body.report.status).toBe("draft");
    expect((await call("repother")("GET", `/me/internships/${eid}/report`)).status).toBe(404);
  });
  it("cannot be sent before the stages are done, or with required sections missing", async () => {
    const send = () => call("repintern")("POST", `/me/internships/${eid}/report/submit`);
    expect((await send()).body).toMatchObject({ error: "MISSING_SECTIONS" });
    await put({ formId: "practice_report", sections: { goals: text(6), work: text(8), skills: text(8), conclusion: text(6), hours: "40" } });
    expect((await send()).body.error).toBe("STAGES_NOT_DONE");
  });
  it("the facts come from the records; the curator sees only sent reports; return with a comment; resubmit; sign", async () => {
    for (const [k, t] of tid.entries()) {
      const sub = await call("repintern")("POST", `/me/internships/${eid}/tasks/${t}/submit`, k === 0 ? { kind: "text", content: "my plan" } : { kind: "link", content: "https://github.com/me/repo" });
      await call("repco")("POST", `/internships/${iid}/submissions/${sub.body.submission.id}/review`, { status: "accepted" });
    }
    expect((await call("repco")("GET", `/internships/${iid}/enrollments/${eid}/report`)).body.report).toBeNull(); // still a draft
    const sent = await call("repintern")("POST", `/me/internships/${eid}/report/submit`);
    expect(sent.status).toBe(200);
    const r1 = sent.body.report;
    expect(r1).toMatchObject({ status: "submitted", version: 1 });
    expect(r1.snapshot.stats).toMatchObject({ accepted: 2, total: 2, percent: 100 });
    expect(r1.snapshot.stages[0].tasks[1].link).toBe("https://github.com/me/repo");
    expect(r1.snapshot.intern.name).toBe("repintern");
    // locked while waiting
    expect((await put({ formId: "practice_report", sections: { goals: "changed after sending" } })).status).toBe(409);
    expect((await call("repintern")("POST", `/internships/${iid}/enrollments/${eid}/report/review`, { action: "sign" })).status).toBe(403);
    expect((await call("repco")("POST", `/internships/${iid}/enrollments/${eid}/report/review`, { action: "return" })).body.error).toBe("COMMENT_REQUIRED");
    const back = await call("repco")("POST", `/internships/${iid}/enrollments/${eid}/report/review`, { action: "return", comment: "Describe the work step by step" });
    expect(back.body.report.status).toBe("returned");
    expect((await call("repintern")("GET", `/me/internships/${eid}/report`)).body.report.returnComment).toBe("Describe the work step by step");
    await put({ formId: "practice_report", sections: { goals: text(6), work: text(30), skills: text(8), conclusion: text(6), hours: "40" } });
    const again = (await call("repintern")("POST", `/me/internships/${eid}/report/submit`)).body.report;
    expect(again.version).toBe(2);
    expect(again.hash).not.toBe(r1.hash);
    const signed = await call("repco")("POST", `/internships/${iid}/enrollments/${eid}/report/review`, { action: "sign" });
    expect(signed.body.report.status).toBe("signed");
    expect(signed.body.report.signature).toMatchObject({ signedBy: uid.repco, keyId: expect.any(String) });
    expect((await call("repco")("POST", `/internships/${iid}/enrollments/${eid}/report/review`, { action: "sign" })).status).toBe(409);
    expect((await put({ formId: "practice_report", sections: { goals: "tamper" } })).status).toBe(409);
  });
  it("anyone can check a signed report; a tampered copy fails; an unsigned one is not valid", async () => {
    const rep = stores.internships.reportOf(eid)!;
    const pub = await call("")("GET", `/verify/internship-report/${rep.id}`);
    expect(pub.body).toMatchObject({ valid: true, company: "AfroWave Pay", intern: "repintern", signedBy: "repco" });
    expect(JSON.stringify(pub.body)).not.toContain("word word"); // the text of the report is not published
    stores.internships.putReport({ ...rep, sections: { ...rep.sections, work: "I did something else" } });
    expect((await call("")("GET", `/verify/internship-report/${rep.id}`)).body).toMatchObject({ valid: false, reason: "CONTENT_CHANGED" });
    stores.internships.putReport({ ...rep, status: "submitted", signature: null });
    expect((await call("")("GET", `/verify/internship-report/${rep.id}`)).body.valid).toBe(false);
    expect((await call("")("GET", "/verify/internship-report/nope")).body.valid).toBe(false);
    stores.internships.putReport(rep);
  });
  it("the hash covers the form, the facts and the version", () => {
    const snap = { internship: { id: "i", title: "t", companyName: "c" }, intern: { name: "n" }, period: { from: 1, to: 2 }, stages: [], stats: { accepted: 0, total: 0, percent: 0 }, defense: { passedAt: null, scorePct: null } };
    const a = reportHash("practice_report", { goals: "a" }, snap, 1);
    expect(reportHash("practice_report", { goals: "a" }, snap, 1)).toBe(a);
    expect(reportHash("practice_report", { goals: "b" }, snap, 1)).not.toBe(a);
    expect(reportHash("practice_report", { goals: "a" }, snap, 2)).not.toBe(a);
    expect(reportHash("practice_report", { goals: "a" }, { ...snap, stats: { ...snap.stats, percent: 100 } }, 1)).not.toBe(a);
  });
});

describe("internship rules (unit)", () => {
  it("chat is not available when minors can join", async () => {
    const { chatAllowed } = await import("../src/internships");
    expect(chatAllowed(buildInternship("o", { ...spec, audience: { kind: "school", schoolId: "s1", minAge: 16 } }) as Internship)).toBe(false);
    expect(chatAllowed(buildInternship("o", spec) as Internship)).toBe(true);
  });
  const i = buildInternship("o", spec) as Internship;
  const en: Enrollment = { id: "e", internshipId: i.id, userId: "u", startedAt: 0, status: "active", defense: { attempts: 0, lastFailedAt: null, passedAt: null, scorePct: null }, acceptedBy: null, completedAt: null };
  it("deadlines: a stage past its due date is overdue until done", () => {
    const day = 86_400_000;
    expect(progressOf(i, en, [], 6 * day).stages[0]!.overdue).toBe(false);
    expect(progressOf(i, en, [], 8 * day).stages[0]!.overdue).toBe(true);
  });
  it("the defense stays closed with no questions", () => {
    const empty = { ...i, defense: { ...i.defense, questions: [] } };
    expect(defenseState(empty, en, []).open).toBe(false);
  });
  it("review cannot target a submission that is not the newest version", () => {
    const t = i.stages[0]!.tasks[0]!;
    const a = submitWork(i, en, [], t.id, { kind: "text", content: "v1" }, 1) as any;
    const rejected = reviewWork(i, a, [a], "c", { status: "needs_changes", comment: "no" }, 2) as any;
    const b = submitWork(i, en, [rejected], t.id, { kind: "text", content: "v2" }, 3) as any;
    expect(reviewWork(i, rejected, [rejected, b], "c", { status: "accepted" }).hasOwnProperty("error")).toBe(true);
  });
});
