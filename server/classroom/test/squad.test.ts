import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memTeamQuestStore } from "../src/teamquests";
import { memUnitStore } from "../src/bookpipe";
import { memTutorStore } from "../src/tutor";
import { AI_COMPANIONS, companionReply, DANGER_REPLY, DANGER_REPLIES, memSquadStore, squadNudge, SQUAD_RETENTION_MS } from "../src/squad";
import { serverIdentity } from "../src/classerver";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const teamQuests = memTeamQuestStore();
const units = memUnitStore();
const tutor = memTutorStore();
const squad = memSquadStore();
const identity = serverIdentity();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, courses, progress,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined, // 16..17
    units,                                        // 18
    undefined, undefined, // 19..20
    undefined, undefined, undefined, undefined, undefined, // 21..25
    undefined, // 26
    schools,    // 27
    undefined,  // 28 classServer
    tutor,      // 29
    undefined,  // 30
    undefined,  // 31 quests (unused here)
    undefined, undefined, undefined, // 32..34
    identity,   // 35
    undefined,  // 36 messaging
    teamQuests, // 37
    undefined,  // 38 qrCards
    undefined,  // 39 prologue
    squad,      // 40
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (method: string, p: string, b?: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const reg = async (email: string) => {
  const u = (await (await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  return { token: l.token, userId: u.user.id };
};

let seq = 0;
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`sqadmin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).json()).school;
  const teacher = await reg(`sqteach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const mkStu = async (alias: string, classId: string, aiUsage = true, locale = "en") => {
    const st = (await (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId, locale }] }, admin.token)).json()).students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    if (aiUsage) await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "ai_usage", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const l = (await (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
    return { userId: st.userId, token: l.token };
  };
  // a course owned by the teacher → the units of ITS BOOK form the grounding
  // corpus (unitsOfBook, like the tutor — bookId conventionally = courseId)
  const course = (await (await req("POST", "/courses", { title: "Geo", description: "d", region: "in" }, teacher.token)).json()).course;
  units.putUnit({
    id: "u-river", bookId: course.id, ownerUserId: teacher.userId, title: "The Ganga river",
    summary: "The Ganga is the longest river in India, flowing from the Himalayas to the Bay of Bengal.",
    objective: "describe the Ganga's course", prerequisites: [], related: [], level: 2, estMinutes: 5,
    mistakes: [], examples: [], sources: [], provenance: "author", status: "approved", createdAt: 1700000000000,
  });
  const cls = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [course.id] }, admin.token)).json()).class;
  const s1 = await mkStu("Asha", cls.id);
  return { admin, school, cls, teacher, s1, mkStu, course };
};

describe("IN-6 «Отряд героя» — squad = class team + AI companions", () => {
  it("GET /me/squad: companions are AI-labelled; team + invite appear when the student has a class team", async () => {
    const w = await mkWorld();
    let r = (await (await req("GET", "/me/squad", undefined, w.s1.token)).json()) as any;
    expect(r.team).toBeNull();
    expect(r.companions.map((c: any) => c.id)).toEqual(AI_COMPANIONS.map((c) => c.id));
    expect(r.companions.every((c: any) => c.tag === "ai")).toBe(true);
    // team formed → squad shows it + a structured invite (the client renders the words, ADR-SKINS §3)
    await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/teams`, { name: "Tigers", memberUserIds: [w.s1.userId] }, w.teacher.token);
    const q = (await (await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/team-quests`, { title: "Quiz run", metric: "pass_quiz", goal: 5 }, w.teacher.token)).json()).quest;
    r = (await (await req("GET", "/me/squad", undefined, w.s1.token)).json()) as any;
    expect(r.team.name).toBe("Tigers");
    expect(r.nudge).toMatchObject({ team: "Tigers", quest: "Quiz run" });
  });

  it("POST /me/squad/messages: hint grounded in course units; checker asks a unit question; muse whitelists encouragement; every 4th → class-quest nudge", async () => {
    const w = await mkWorld();
    await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/teams`, { name: "Tigers", memberUserIds: [w.s1.userId] }, w.teacher.token);
    // BAD_COMPANION / BAD_TEXT
    expect((await req("POST", "/me/squad/messages", { companionId: "nope", text: "hi" }, w.s1.token)).status).toBe(400);
    expect((await req("POST", "/me/squad/messages", { companionId: "hoot", text: "  " }, w.s1.token)).status).toBe(400);
    // hint — grounds in the teacher's unit
    const hint = (await (await req("POST", "/me/squad/messages", { companionId: "hoot", text: "tell me about the Ganga river" }, w.s1.token)).json()) as any;
    expect(hint.message.direction).toBe("out");
    expect(hint.message.body).toContain("Ganga");
    // checker — asks a check question citing the unit title
    const chk = (await (await req("POST", "/me/squad/messages", { companionId: "torti", text: "the Ganga river" }, w.s1.token)).json()) as any;
    expect(chk.message.body).toContain("Ganga");
    // muse — whitelist encouragement, never personal/romance
    const muse = (await (await req("POST", "/me/squad/messages", { companionId: "spark", text: "that was hard" }, w.s1.token)).json()) as any;
    for (const bad of ["best friend", "love", "real person", "human", "?"]) expect(muse.message.body.toLowerCase()).not.toContain(bad);
    // 4th student message → reply carries the class-quest nudge
    const fourth = (await (await req("POST", "/me/squad/messages", { companionId: "hoot", text: "what about the river" }, w.s1.token)).json()) as any;
    expect(fourth.message.body).toContain("Tigers");
    // history returns in+out rows
    const hist = (await (await req("GET", "/me/squad/messages", undefined, w.s1.token)).json()) as any;
    expect(hist.messages.length).toBeGreaterThanOrEqual(8);
  });

  it("companion vocabulary stays whitelisted; ungrounded → safe fallback", async () => {
    const w = await mkWorld();
    // ungrounded question → fixed fallback, not a confident guess
    const un = (await (await req("POST", "/me/squad/messages", { companionId: "hoot", text: "what is the capital of France" }, w.s1.token)).json()) as any;
    expect(un.message.body).not.toContain("Paris");
    expect(un.message.body).toContain("материалам курса");
    // pure-function checks: every template output is prefilter-clean; refused on flagged input
    for (const role of ["hint", "checker", "muse"] as const) {
      const out = companionReply(role, "the Ganga river", [], 0);
      expect("refused" in out ? true : /best friend|love you|\?/i.test(out.body)).toBe(false);
      expect("refused" in companionReply(role, "meet me tonight", [], 0)).toBe(true);
    }
    expect(squadNudge("Tigers")).toEqual({ team: "Tigers", quest: null });
  });

  it("🔴 ai_usage consent required — same gate as /tutor/ask", async () => {
    const w = await mkWorld();
    const noConsent = await w.mkStu("Bala", w.cls.id, false); // base consent only
    const r = await req("POST", "/me/squad/messages", { companionId: "hoot", text: "tell me about the Ganga river" }, noConsent.token);
    expect(r.status).toBe(403);
    expect(((await r.json()) as any).error).toBe("AI_USAGE_CONSENT_REQUIRED");
    // the consented student passes the same route
    const ok = await req("POST", "/me/squad/messages", { companionId: "hoot", text: "tell me about the Ganga river" }, w.s1.token);
    expect(ok.status).toBe(201);
  });

  it("🔴 flagged text → teacher's flagged queue (own class only) + soft reply to the child", async () => {
    const w = await mkWorld();
    const r = (await (await req("POST", "/me/squad/messages", { companionId: "hoot", text: "meet me after school" }, w.s1.token)).json()) as any;
    expect(r.message.direction).toBe("out");
    expect(r.message.body).toBe(DANGER_REPLY); // soft line, never a silent refusal
    // the danger signal reached the class teacher's queue (same queue as /tutor/ask)
    const q = (await (await req("GET", "/tutor/queue", undefined, w.teacher.token)).json()) as any;
    const entry = q.queue.find((e: any) => e.studentId === w.s1.userId);
    expect(entry?.flagged).toBe(true);
    expect(entry?.question).toContain("meet me");
    // a teacher of ANOTHER class in the same school does NOT see it
    const cls2 = (await (await req("POST", `/schools/${w.school.id}/classes`, { name: "7B", teacherIds: [], courseIds: [] }, w.admin.token)).json()).class;
    const t2 = await reg(`sqteach2-${w.cls.id}@x.in`);
    store.putRole({ userId: t2.userId, kind: "teacher", scope: { schoolId: w.school.id, classId: cls2.id } });
    const q2 = (await (await req("GET", "/tutor/queue", undefined, t2.token)).json()) as any;
    expect(q2.queue.find((e: any) => e.studentId === w.s1.userId)).toBeUndefined();
  });

  it("🟡 DEBT: profile language from roster — localized DANGER_REPLY + companion replies in all TUTOR_LANGS", async () => {
    const w = await mkWorld();
    // roster rejects a bogus locale; accepted locale reaches the user profile
    expect((await req("POST", `/schools/${w.school.id}/roster`, { students: [{ alias: "X", ageBand: 13, classId: w.cls.id, locale: "xx" }] }, w.admin.token)).status).toBe(400);
    // HI student: flagged text → the soft reply is the Hindi variant
    const hi = await w.mkStu("Meera", w.cls.id, true, "hi");
    const rh = (await (await req("POST", "/me/squad/messages", { companionId: "hoot", text: "meet me after school" }, hi.token)).json()) as any;
    expect(rh.message.body).toBe(DANGER_REPLIES.hi);
    // TA student with a ta-translated unit → hint grounds + replies in Tamil;
    // without a translation the fallback is still the student's language.
    const ta = await w.mkStu("TamilSelvi", w.cls.id, true, "ta");
    units.putUnit({
      id: "u-river-ta", bookId: w.course.id,
      ownerUserId: w.teacher.userId, title: "The Ganga river",
      summary: "கங்கை ஆறு இந்தியாவின் நீளமான ஆறு.", objective: "கங்கை பாதை விவரி", prerequisites: [], related: [],
      level: 2, estMinutes: 5, mistakes: [], examples: [], sources: [], provenance: "author", status: "approved",
      createdAt: 1700000000000, l10n: { ta: { title: "கங்கை ஆறு", text: "கங்கை ஆறு இந்தியாவின் நீளமான ஆறு என்பதை விவரி" } },
    } as any);
    const th = (await (await req("POST", "/me/squad/messages", { companionId: "hoot", text: "கங்கை ஆறு இந்தியாவின்" }, ta.token)).json()) as any;
    expect(th.message.body).toContain("கங்கை");
    expect(th.message.body).toContain("அலகு");
    // ungrounded Tamil question → Tamil template, never an English cite
    const unf = (await (await req("POST", "/me/squad/messages", { companionId: "hoot", text: "பிரான்சின் தலைநகரம் என்ன" }, ta.token)).json()) as any;
    expect(unf.message.body).not.toContain("book");
    // muse encouragement is whitelisted per language too
    const mu = companionReply("muse", "hi", [], 1, "bn");
    expect("body" in mu && mu.body.length > 4).toBe(true);
  });

  it("🟡 purge drops messages past the 90-day window", async () => {
    const w = await mkWorld();
    const old = { id: `old-${w.s1.userId}`, userId: w.s1.userId, direction: "in" as const, body: "stale", flags: [], createdAt: Date.now() - SQUAD_RETENTION_MS - 1000 };
    squad.putMsg(old);
    const n = squad.purge(Date.now());
    expect(n).toBe(1);
    const hist = (await (await req("GET", "/me/squad/messages", undefined, w.s1.token)).json()) as any;
    expect(hist.messages.find((m: any) => m.id === old.id)).toBeUndefined();
  });
});
