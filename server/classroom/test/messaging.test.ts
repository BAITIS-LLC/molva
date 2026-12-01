import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memMessagingStore } from "../src/messaging";
import { outboundManifest } from "../src/classerver";
import { setClock } from "../src/clock";

const store = memStore();
const schools = memSchoolStore();
const messaging = memMessagingStore();
process.env.RATE_LIMIT_PER_MIN = "5000"; // test does many register/login calls back-to-back
let srv: Server, port: number;
beforeAll(async () => {
  // 15 June 2026 08:00 UTC is 13:30 in Asia/Kolkata, outside the teen window 21:00–07:00.
  setClock(() => new Date("2026-06-15T08:00:00Z"));
  // 36 positional params — real stores for schools (27) and messaging (36); rest get mem defaults
  srv = makeApi(
    store, memCourseStore(), memProgressStore(),
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, // 20..26
    schools,                                    // 27
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, // 28..35
    messaging,                                  // 36
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => { setClock(null); srv.close(); });

const post = (p: string, b: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(b) });
const get = (p: string, t: string) => fetch(`http://localhost:${port}${p}`, { headers: { authorization: `Bearer ${t}` } });
const put = (p: string, b: object, t: string) =>
  fetch(`http://localhost:${port}${p}`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${t}` }, body: JSON.stringify(b) });
const reg = async (email: string) => {
  const u = (await (await post("/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await post("/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  return { token: l.token, userId: u.user.id };
};
let seq = 0;
/** World: platform admin + school (region in, messaging flag ON) + class with
 *  teachers + rostered student with base+messaging consents + activated login. */
const mkWorld = async (opts: { flag?: boolean; teachers?: number; consent?: boolean; extraTeacherIds?: string[] } = {}) => {
  const n = ++seq;
  const admin = await reg(`pl${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await post("/schools", { name: "KV", region: "in" }, admin.token)).json()).school;
  if (opts.flag !== false)
    await put(`/schools/${school.id}/flags`, { flags: { messaging: true } }, admin.token);
  const teachers: { token: string; userId: string }[] = [];
  for (let i = 0; i < (opts.teachers ?? 2); i++) {
    const t = await reg(`t${n}x${i}@x.in`);
    store.putRole({ userId: t.userId, kind: "teacher", scope: { schoolId: school.id } });
    teachers.push(t);
  }
  const cls = (await (await post(`/schools/${school.id}/classes`, { name: "7A", teacherIds: [...teachers.map((t) => t.userId), ...(opts.extraTeacherIds ?? [])] }, admin.token)).json()).class;
  const st = (await (await post(`/schools/${school.id}/roster`, { students: [{ alias: "Asha", ageBand: 13, classId: cls.id }] }, admin.token)).json()).students[0];
  await post(`/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
  if (opts.consent !== false) // consent:false = base only, messaging gate missing
    await post(`/schools/${school.id}/consents`, { studentId: st.userId, kind: "messaging", formReceived: true }, admin.token);
  await post("/auth/activate", { code: st.code, password: "pw-123456" });
  const stuEmail = `st-${st.userId}@school.local`;
  const stuLogin = (await (await post("/auth/login", { region: "in", email: stuEmail, password: "pw-123456" })).json()) as any;
  return { admin, school, cls, teachers, student: { userId: st.userId, token: stuLogin.token, email: stuEmail } };
};
/** Second rostered student in the same class — activated, consented, logged in. */
const addStu = async (w: Awaited<ReturnType<typeof mkWorld>>, alias: string) => {
  const st = (await (await post(`/schools/${w.school.id}/roster`, { students: [{ alias, ageBand: 13, classId: w.cls.id }] }, w.admin.token)).json()).students[0];
  await post(`/schools/${w.school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, w.admin.token);
  await post(`/schools/${w.school.id}/consents`, { studentId: st.userId, kind: "messaging", formReceived: true }, w.admin.token);
  await post("/auth/activate", { code: st.code, password: "pw-123456" });
  const l = (await (await post("/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
  return l.token as string;
};

describe("C-8 DM gates (PLAN-C8 §3/§4)", () => {
  it("student↔student DM is forbidden by type; DM needs the school flag", async () => {
    const w = await mkWorld();
    const st2 = (await (await post(`/schools/${w.school.id}/roster`, { students: [{ alias: "Ravi", ageBand: 14, classId: w.cls.id }] }, w.admin.token)).json()).students[0];
    expect((await post("/msg/dm", { userId: st2.userId }, w.student.token)).status).toBe(403);
    expect(((await (await post("/msg/dm", { userId: st2.userId }, w.student.token)).json()) as any).error).toBe("AGE_MESSAGING");
    const w2 = await mkWorld({ flag: false });
    expect(((await (await post("/msg/dm", { userId: w2.teachers[0]!.userId }, w2.student.token)).json()) as any).error).toBe("MESSAGING_DISABLED");
  });
  it("DM needs parental messaging consent + class teacher + second adult", async () => {
    const w = await mkWorld({ consent: false });
    expect(((await (await post("/msg/dm", { userId: w.teachers[0]!.userId }, w.student.token)).json()) as any).error).toBe("CONSENT_REQUIRED");
    const w2 = await mkWorld();
    const outsider = await reg("outsider@x.in");
    store.putRole({ userId: outsider.userId, kind: "teacher", scope: { schoolId: w2.school.id } });
    expect(((await (await post("/msg/dm", { userId: outsider.userId }, w2.student.token)).json()) as any).error).toBe("NOT_CLASS_TEACHER");
  });
  it("codex #91: listed-but-unconfirmed teacherIds open no DM — no role, wrong-school role", async () => {
    const ghost = await reg("ghost@x.in"); // registered, never granted any role
    const w = await mkWorld({ teachers: 1 });
    const rejected = await post(`/schools/${w.school.id}/classes`, { name: "7G", teacherIds: [w.teachers[0]!.userId, ghost.userId] }, w.admin.token);
    expect(rejected.status).toBe(400);
    expect(((await rejected.json()) as any).error).toBe("BAD_TEACHER");
    // legacy row: the id was stored before the check. It still opens no DM.
    const cls = schools.classGroupById(w.cls.id)!;
    schools.putClassGroup({ ...cls, teacherIds: [...cls.teacherIds, ghost.userId] });
    expect(((await (await post("/msg/dm", { userId: ghost.userId }, w.student.token)).json()) as any).error).toBe("NOT_CLASS_TEACHER");
    // the DM to the real teacher opens — the *school_admin* (creator) is the
    // second confirmed adult; the listed ghost contributes nothing
    const dm = (await (await post("/msg/dm", { userId: w.teachers[0]!.userId }, w.student.token)).json()).thread;
    expect(dm.kind).toBe("ts_dm");
    // a teacher role scoped to a DIFFERENT school still does not confirm
    const w2 = await mkWorld({ teachers: 1 });
    store.putRole({ userId: ghost.userId, kind: "teacher", scope: { schoolId: w2.school.id } });
    expect(((await (await post("/msg/dm", { userId: ghost.userId }, w.student.token)).json()) as any).error).toBe("NOT_CLASS_TEACHER");
  });
  it("codex #91: a disabled second adult cannot satisfy the rule; a listed-but-roleless 'teacher' cannot read a ts_dm", async () => {
    const w = await mkWorld(); // two confirmed teachers in the class
    // disable BOTH the second teacher AND the school_admin (creator) → no
    // confirmed second adult is left → DM refuses to open
    for (const uid of [w.teachers[1]!.userId, w.admin.userId])
      store.updateUser({ ...store.userById(uid)!, status: "disabled" });
    expect(((await (await post("/msg/dm", { userId: w.teachers[0]!.userId }, w.student.token)).json()) as any).error).toBe("SECOND_ADULT_REQUIRED");

    // a ghost listed in teacherIds with no teacher role gets no second-adult read
    const ghost = await reg("ghost-reader@x.in");
    const w2 = await mkWorld();
    const cls2 = schools.classGroupById(w2.cls.id)!;
    schools.putClassGroup({ ...cls2, teacherIds: [...cls2.teacherIds, ghost.userId] });
    const dm = (await (await post("/msg/dm", { userId: w2.teachers[0]!.userId }, w2.student.token)).json()).thread;
    expect(dm.kind).toBe("ts_dm");
    expect(((await (await get(`/msg/threads/${dm.id}/messages`, ghost.token)).json()) as any).error).toBe("NOT_MEMBER");
    // while the real second teacher still reads fine
    const ok = await get(`/msg/threads/${dm.id}/messages`, w2.teachers[1]!.token);
    expect(ok.status).toBe(200);
  });
  it("second-adult rule (unit): lone teacher, no other school_admin anywhere → SECOND_ADULT_REQUIRED", async () => {
    const { dmGate } = await import("../src/messaging");
    const sc = memSchoolStore(), ms = memMessagingStore();
    sc.putSchool({ id: "s9", name: "K", region: "in", contractFlags: { messaging: true }, createdAt: 0 });
    sc.putClassGroup({ id: "g9", schoolId: "s9", name: "7A", teacherIds: ["t1"], courseIds: [] });
    sc.putSchoolStudent({ userId: "u9", schoolId: "s9", classId: "g9", ageBand: 13, firstLoginCodeHash: null, firstLoginExpiresAt: null });
    sc.putParentalConsent({ id: "c9", studentId: "u9", kind: "messaging", fileUri: null, grantedByUserId: "a", grantedAt: 0, revokedAt: null });
    // dmGate takes the live Store: listed-but-roleless IDs prove nothing (codex #91)
    const fakeStore = (roles: object[], status: Record<string, string> = {}) => ({
      rolesAll: () => roles, userById: (id: string) => ({ id, status: status[id] ?? "active" }),
    }) as any;
    const tRole = { userId: "t1", kind: "teacher", scope: { schoolId: "s9" } };
    const saRole = { userId: "sa", kind: "school_admin", scope: { schoolId: "s9" } };
    expect(dmGate(ms, sc, fakeStore([tRole]), "s9", "u9", "t1")).toEqual({ ok: false, error: "SECOND_ADULT_REQUIRED" });
    expect(dmGate(ms, sc, fakeStore([tRole, saRole]), "s9", "u9", "t1")).toEqual({ ok: true });
    // t1 listed in teacherIds but holding no teacher role → NOT_CLASS_TEACHER
    expect(dmGate(ms, sc, fakeStore([saRole]), "s9", "u9", "t1")).toEqual({ ok: false, error: "NOT_CLASS_TEACHER" });
    // a listed second teacher who is disabled cannot satisfy the two-adult rule
    const t2Role = { userId: "t2", kind: "teacher", scope: { schoolId: "s9" } };
    sc.classGroupById("g9")!.teacherIds.push("t2");
    expect(dmGate(ms, sc, fakeStore([tRole, t2Role], { t2: "disabled" }), "s9", "u9", "t1")).toEqual({ ok: false, error: "SECOND_ADULT_REQUIRED" });
  });
  it("DM opens both directions; same pair reuses the thread", async () => {
    const w = await mkWorld();
    const t1 = (await (await post("/msg/dm", { userId: w.teachers[0]!.userId }, w.student.token)).json()).thread;
    expect(t1.kind).toBe("ts_dm");
    const t2 = (await (await post("/msg/dm", { userId: w.student.userId }, w.teachers[0]!.token)).json()).thread;
    expect(t2.id).toBe(t1.id); // idempotent — teacher-initiated finds the same room
  });
});

describe("C-8 pipeline §5 — prefilter, quiet hours, rates", () => {
  it("prefilter holds grooming EN + romanized Hindi + devanagari; clean text passes", async () => {
    const w = await mkWorld();
    const s2 = await addStu(w, "Ravi"); // rostered BEFORE the thread exists → member
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c1", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    const send = async (body: string, tok = w.student.token) =>
      ((await (await post(`/msg/threads/${lt.id}/messages`, { body }, tok)).json()) as any).message.status;
    expect(await send("meet me on telegram tonight")).toBe("held");
    expect(await send("insta pe aao")).toBe("held"); // Hinglish (Slava #89)
    expect(await send("मुझे मिलो कल")).toBe("held"); // devanagari
    expect(await send("call me 9876543210")).toBe("held"); // PII
    // student rate is 5/min — the rest goes through the second student
    expect(await send("see http://evil.example", s2)).toBe("held"); // link
    expect(await send("can you explain question 4?", s2)).toBe("sent");
  });
  it("codex #91: safety hold beats quiet hours; morning delivery re-runs moderation", async () => {
    const w = await mkWorld({ teachers: 1 });
    // quiet policy covering the whole day → every teacher→student DM is quiet-held
    await put(`/schools/${w.school.id}/reminder-policy`, { policy: { quietFrom: "00:00", quietTo: "23:59" } }, w.admin.token);
    const dm = (await (await post("/msg/dm", { userId: w.teachers[0]!.userId }, w.student.token)).json()).thread;
    // flagged text inside quiet hours → held, NOT held_quiet
    const bad = (await (await post(`/msg/threads/${dm.id}/messages`, { body: "meet me on telegram tonight" }, w.teachers[0]!.token)).json()) as any;
    expect(bad.message.status).toBe("held");
    // clean text inside quiet hours → held_quiet
    const ok = (await (await post(`/msg/threads/${dm.id}/messages`, { body: "homework is on page 12" }, w.teachers[0]!.token)).json()) as any;
    expect(ok.message.status).toBe("held_quiet");
    // a held_quiet whose body is flagged materializes to held at morning, never sent
    messaging.putMessage({ id: "q-flag", threadId: dm.id, authorUserId: w.teachers[0]!.userId, body: "insta pe aao", status: "held_quiet", flags: ["grooming"], deliverAfter: Date.now() - 1000, createdAt: Date.now() });
    const list = (await (await get(`/msg/threads/${dm.id}/messages`, w.student.token)).json()) as any;
    expect(list.messages.find((x: any) => x.id === "q-flag").status).toBe("held");
  });
  it("codex #91: bodies of held/held_quiet/rejected are withheld from ordinary participants", async () => {
    const w = await mkWorld();
    const s2 = await addStu(w, "Ravi"); // rostered before the thread → member
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c1", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    const held = (await (await post(`/msg/threads/${lt.id}/messages`, { body: "meet me on telegram tonight" }, w.student.token)).json()) as any;
    expect(held.message.status).toBe("held");
    // another student member sees the row but NOT the body
    const list2 = (await (await get(`/msg/threads/${lt.id}/messages`, s2)).json()) as any;
    const m2 = list2.messages.find((x: any) => x.id === held.message.id);
    expect(m2.status).toBe("held");
    expect(m2.body).toBeUndefined();
    // the author still sees own text; staff members see body + flags
    const me = (await (await get(`/msg/threads/${lt.id}/messages`, w.student.token)).json()) as any;
    expect(me.messages.find((x: any) => x.id === held.message.id).body).toBe("meet me on telegram tonight");
    const staff = (await (await get(`/msg/threads/${lt.id}/messages`, w.teachers[0]!.token)).json()) as any;
    expect(staff.messages.find((x: any) => x.id === held.message.id).body).toBe("meet me on telegram tonight");
    // a rejected message also withholds its body (severe flags bypass teachers → school_admin rejects)
    const rej = await post(`/msg/mod/${held.message.id}`, { action: "reject" }, w.admin.token);
    expect(rej.status).toBe(200);
    const list3 = (await (await get(`/msg/threads/${lt.id}/messages`, s2)).json()) as any;
    const m3 = list3.messages.find((x: any) => x.id === held.message.id);
    expect(m3.status).toBe("rejected");
    expect(m3.body).toBeUndefined();
    // held_quiet likewise: student sees the status row, never the body
    await put(`/schools/${w.school.id}/reminder-policy`, { policy: { quietFrom: "00:00", quietTo: "23:59" } }, w.admin.token);
    const dm = (await (await post("/msg/dm", { userId: w.teachers[0]!.userId }, w.student.token)).json()).thread;
    const q = (await (await post(`/msg/threads/${dm.id}/messages`, { body: "read pages 1–3 tonight" }, w.teachers[0]!.token)).json()) as any;
    expect(q.message.status).toBe("held_quiet");
    const slist = (await (await get(`/msg/threads/${dm.id}/messages`, w.student.token)).json()) as any;
    const mq = slist.messages.find((x: any) => x.id === q.message.id);
    expect(mq.status).toBe("held_quiet");
    expect(mq.body).toBeUndefined();
  });
  it("codex #91: withdrawing consent (or the school flag) freezes an existing DM — post AND read", async () => {
    const w = await mkWorld();
    const dm = (await (await post("/msg/dm", { userId: w.teachers[0]!.userId }, w.student.token)).json()).thread;
    expect(dm.kind).toBe("ts_dm");
    const first = await post(`/msg/threads/${dm.id}/messages`, { body: "hi" }, w.student.token);
    expect(first.status).toBe(201);
    // revoke the messaging consent
    const cons = (await (await get(`/schools/${w.school.id}/consents?studentId=${w.student.userId}`, w.admin.token)).json()).consents;
    const mc = cons.find((c: any) => c.kind === "messaging");
    await post(`/schools/${w.school.id}/consents/${mc.id}/revoke`, {}, w.admin.token);
    // fail-closed on BOTH write and read, for BOTH sides of the DM
    expect((await post(`/msg/threads/${dm.id}/messages`, { body: "hi" }, w.student.token)).status).toBe(403);
    expect(((await (await get(`/msg/threads/${dm.id}/messages`, w.student.token)).json()) as any).error).toBe("CONSENT_REQUIRED");
    expect(((await (await post(`/msg/threads/${dm.id}/messages`, { body: "hi" }, w.teachers[0]!.token)).json()) as any).error).toBe("CONSENT_REQUIRED");
    // and when the school flag is switched off entirely
    await put(`/schools/${w.school.id}/flags`, { flags: { messaging: false } }, w.admin.token);
    expect(((await (await get(`/msg/threads/${dm.id}/messages`, w.teachers[0]!.token)).json()) as any).error).toBe("MESSAGING_DISABLED");
  });
  it("self-harm: held in the queue, but the sender NEVER sees the flag", async () => {
    const w = await mkWorld();
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c2", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    const m = (await (await post(`/msg/threads/${lt.id}/messages`, { body: "i want to kill myself" }, w.student.token)).json()) as any;
    expect(m.message.status).toBe("sent"); // sender sees normal delivery
    expect(m.message.flags).toBe(undefined); // and never the flag list
    const q = (await (await get("/msg/queue", w.teachers[0]!.token)).json()) as any;
    const held = q.queue.find((x: any) => x.id === m.message.id);
    expect(held.status).toBe("held");
    expect(held.flags).toContain("self_harm"); // staff see the real flag
  });
  it("quiet hours: teacher→student DM is held_quiet until morning; group thread unaffected", async () => {
    const w = await mkWorld();
    await put(`/schools/${w.school.id}/reminder-policy`, { policy: { quietFrom: "00:00", quietTo: "23:59" } }, w.admin.token);
    const dm = (await (await post("/msg/dm", { userId: w.student.userId }, w.teachers[0]!.token)).json()).thread;
    const m = (await (await post(`/msg/threads/${dm.id}/messages`, { body: "read this" }, w.teachers[0]!.token)).json()) as any;
    expect(m.message.status).toBe("held_quiet");
    expect(m.message.deliverAfter).toBeGreaterThan(Date.now());
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c3", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    const g = (await (await post(`/msg/threads/${lt.id}/messages`, { body: "class note" }, w.teachers[0]!.token)).json()) as any;
    expect(g.message.status).toBe("sent"); // group threads are not quiet-held
  });
  it("held_quiet materializes to sent after deliverAfter; non-member can't read", async () => {
    const w = await mkWorld();
    const dm = (await (await post("/msg/dm", { userId: w.student.userId }, w.teachers[0]!.token)).json()).thread;
    messaging.putMessage({ id: "m-past", threadId: dm.id, authorUserId: w.teachers[0]!.userId, body: "late note", status: "held_quiet", flags: [], deliverAfter: Date.now() - 1000, createdAt: Date.now() - 2000 });
    const msgs = (await (await get(`/msg/threads/${dm.id}/messages`, w.student.token)).json()) as any;
    expect(msgs.messages.find((x: any) => x.id === "m-past").status).toBe("sent");
    const stranger = (await mkWorld()).student;
    expect((await get(`/msg/threads/${dm.id}/messages`, stranger.token)).status).toBe(403);
  });
  it("student rate: 6th message inside a minute is RATE_LIMITED (5/min)", async () => {
    const w = await mkWorld();
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c4", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    for (let i = 0; i < 5; i++) expect((await post(`/msg/threads/${lt.id}/messages`, { body: `n${i}` }, w.student.token)).status).toBe(201);
    expect((await post(`/msg/threads/${lt.id}/messages`, { body: "sixth" }, w.student.token)).status).toBe(429);
  });
});

describe("C-8 moderation, POCSO, blocks (§5/§6)", () => {
  it("queue routing: teacher sees own-class student flags, never staff-authored; admin sees all but own; severe → platform", async () => {
    const w = await mkWorld();
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c5", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    const sm = (await (await post(`/msg/threads/${lt.id}/messages`, { body: "aadhaar 123456789012" }, w.student.token)).json()) as any; // held, pii
    const tm = (await (await post(`/msg/threads/${lt.id}/messages`, { body: "send me nudes" }, w.teachers[0]!.token)).json()) as any; // held, sexual — staff-authored
    const q1 = (await (await get("/msg/queue", w.teachers[0]!.token)).json()) as any;
    expect(q1.queue.some((x: any) => x.id === sm.message.id)).toBe(true);
    expect(q1.queue.some((x: any) => x.id === tm.message.id)).toBe(false); // flag on staff bypasses the flagged person
    const qa = (await (await get("/msg/queue", w.admin.token)).json()) as any;
    expect(qa.queue.some((x: any) => x.id === tm.message.id)).toBe(true); // school_admin sees it
    expect(qa.queue.some((x: any) => x.id === sm.message.id)).toBe(true);
    // pure platform_admin (no school roles) sees only T1/T3-severe / staff-authored
    const plat = await reg("pureplat@x.in");
    store.putRole({ userId: plat.userId, kind: "platform_admin", scope: {} });
    const qp = (await (await get("/msg/queue", plat.token)).json()) as any;
    expect(qp.queue.some((x: any) => x.id === tm.message.id)).toBe(true);  // T1/T3 → platform
    expect(qp.queue.some((x: any) => x.id === sm.message.id)).toBe(false); // ordinary pii stays school-side
    const w2 = await mkWorld(); // foreign school's teacher sees nothing
    expect(((await (await get("/msg/queue", w2.teachers[0]!.token)).json()) as any).queue.length).toBe(0);
  });
  it("POCSO: report grooming on a staff message freezes the adult + legal-holds the thread; export is admin-only", async () => {
    const w = await mkWorld();
    const dm = (await (await post("/msg/dm", { userId: w.student.userId }, w.teachers[0]!.token)).json()).thread;
    const m = (await (await post(`/msg/threads/${dm.id}/messages`, { body: "ok" }, w.teachers[0]!.token)).json()) as any;
    const unconfirmed = await post(`/msg/messages/${m.message.id}/report`, { reason: "grooming" }, w.student.token);
    expect(unconfirmed.status).toBe(409);
    expect(((await unconfirmed.json()) as any).error).toBe("CONFIRM_REQUIRED");
    expect(store.userById(w.teachers[0]!.userId)?.status).toBe("active");
    const rep = (await (await post(`/msg/messages/${m.message.id}/report`, { reason: "grooming", confirm: true }, w.student.token)).json()) as any;
    expect(rep.report.status).toBe("frozen");
    // the frozen adult's account is disabled — issueSession refuses it
    expect(store.userById(w.teachers[0]!.userId)?.status).toBe("disabled");
    const teacher = store.userById(w.teachers[0]!.userId)!;
    const teacherLogin = await post("/auth/login", { region: "in", email: teacher.email, password: "pw-123456" });
    expect(teacherLogin.status).toBe(403);
    expect(((await teacherLogin.json()) as any).error).toBe("ACCOUNT_DISABLED");
    const login = await post("/auth/login", { region: "in", email: `st-${w.student.userId}@school.local`, password: "pw-123456" });
    expect(login.status).toBe(200); // student unaffected
    // new posts to the held thread are refused
    expect(((await (await post(`/msg/threads/${dm.id}/messages`, { body: "hi" }, w.student.token)).json()) as any).error).toBe("THREAD_FROZEN");
    // evidence export: school_admin of THAT school or platform only
    const foreign = await mkWorld();
    const fa = await reg("foreign-sa@x.in");
    store.putRole({ userId: fa.userId, kind: "school_admin", scope: { schoolId: foreign.school.id } });
    expect((await get(`/msg/reports/frozen/${dm.id}`, fa.token)).status).toBe(403); // admin of ANOTHER school: no
    expect((await get(`/msg/reports/frozen/${dm.id}`, foreign.student.token)).status).toBe(403);
    const ev = (await (await get(`/msg/reports/frozen/${dm.id}`, w.admin.token)).json()) as any;
    expect(ev.thread.legalHold).toBe(true);
    expect(ev.messages.length).toBe(1);
    expect(ev.reports[0].status).toBe("frozen");
  });
  it("student blocks a teacher (needs own complaint); pair can never DM again", async () => {
    const w = await mkWorld();
    const dm = (await (await post("/msg/dm", { userId: w.student.userId }, w.teachers[0]!.token)).json()).thread;
    const m = (await (await post(`/msg/threads/${dm.id}/messages`, { body: "hi" }, w.teachers[0]!.token)).json()) as any;
    const rep = (await (await post(`/msg/messages/${m.message.id}/report`, { reason: "bullying" }, w.student.token)).json()) as any;
    expect((await post(`/msg/teachers/${w.teachers[0]!.userId}/block`, { reportId: rep.report.id }, w.student.token)).status).toBe(201);
    expect(((await (await post("/msg/dm", { userId: w.teachers[0]!.userId }, w.student.token)).json()) as any).error).toBe("BLOCKED");
    expect(((await (await post(`/msg/threads/${dm.id}/messages`, { body: "x" }, w.student.token)).json()) as any).error).toBe("THREAD_FROZEN"); // existing DM locked
  });
  it("mod actions: admin releases/rejects/locks; teacher can't act on staff-authored holds", async () => {
    const w = await mkWorld();
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c6", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    const hm = (await (await post(`/msg/threads/${lt.id}/messages`, { body: "insta pe aao" }, w.student.token)).json()) as any;
    expect((await post(`/msg/mod/${hm.message.id}`, { action: "release" }, w.admin.token)).status).toBe(200);
    expect(((await (await get(`/msg/threads/${lt.id}/messages`, w.student.token)).json()) as any).messages.find((x: any) => x.id === hm.message.id).status).toBe("sent");
    const tm = (await (await post(`/msg/threads/${lt.id}/messages`, { body: "send nudes" }, w.teachers[0]!.token)).json()) as any;
    expect((await post(`/msg/mod/${tm.message.id}`, { action: "release" }, w.teachers[0]!.token)).status).toBe(403); // bypasses flagged person
    expect((await post(`/msg/mod/${tm.message.id}`, { action: "release" }, w.admin.token)).status).toBe(200); // admin acts
    expect((await post(`/msg/mod/${hm.message.id}`, { action: "lock_thread" }, w.admin.token)).status).toBe(200);
    expect(((await (await post(`/msg/threads/${lt.id}/messages`, { body: "x" }, w.student.token)).json()) as any).error).toBe("THREAD_FROZEN");
  });
  it("mute: teacher silences a member; muted member can't post", async () => {
    const w = await mkWorld();
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c7", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    expect((await post(`/msg/threads/${lt.id}/mute`, { userId: w.student.userId }, w.teachers[0]!.token)).status).toBe(200);
    expect(((await (await post(`/msg/threads/${lt.id}/messages`, { body: "x" }, w.student.token)).json()) as any).error).toBe("MUTED");
    expect((await post(`/msg/threads/${lt.id}/mute`, { userId: w.teachers[1]!.userId }, w.student.token)).status).toBe(403); // student can't mute
  });
  it("second adult reads the DM (permanent access) — every read logged", async () => {
    const w = await mkWorld();
    const dm = (await (await post("/msg/dm", { userId: w.student.userId }, w.teachers[0]!.token)).json()).thread;
    await post(`/msg/threads/${dm.id}/messages`, { body: "draft" }, w.student.token);
    const r = await get(`/msg/threads/${dm.id}/messages`, w.teachers[1]!.token); // t2 is NOT a member
    expect(r.status).toBe(200);
    expect(messaging.dmReadsOf(dm.id).some((l) => l.readerUserId === w.teachers[1]!.userId)).toBe(true);
    const outsider = await mkWorld();
    expect((await get(`/msg/threads/${dm.id}/messages`, outsider.teachers[0]!.token)).status).toBe(403); // foreign-school teacher: no
  });
  it("retention: held/rejected purge after 90d; sent after ~year+30d; legal hold kept", () => {
    const now = Date.now();
    const ms = memMessagingStore();
    ms.putThread({ id: "t1", kind: "lesson_thread", schoolId: "s", legalHold: false, locked: false, createdAt: 0 });
    ms.putThread({ id: "t2", kind: "lesson_thread", schoolId: "s", legalHold: true, locked: false, createdAt: 0 });
    ms.putMessage({ id: "h", threadId: "t1", authorUserId: "u", body: "x", status: "held", flags: [], createdAt: now - 91 * 86400_000 });
    ms.putMessage({ id: "h2", threadId: "t1", authorUserId: "u", body: "x", status: "held", flags: [], createdAt: now - 10 * 86400_000 });
    ms.putMessage({ id: "s1", threadId: "t1", authorUserId: "u", body: "x", status: "sent", flags: [], createdAt: now - 401 * 86400_000 });
    ms.putMessage({ id: "s2", threadId: "t2", authorUserId: "u", body: "x", status: "sent", flags: [], createdAt: now - 401 * 86400_000 }); // legalHold → kept
    ms.putMessage({ id: "ev", threadId: "t2", authorUserId: "u", body: "x", status: "held", flags: [], createdAt: now - 91 * 86400_000 }); // held under hold — the evidence itself
    expect(ms.purge(now)).toBe(2);
    expect(ms.messageById("h")).toBeUndefined();
    expect(ms.messageById("s1")).toBeUndefined();
    expect(ms.messageById("h2")).toBeDefined();
    expect(ms.messageById("s2")).toBeDefined(); // legal hold survives
    expect(ms.messageById("ev")).toBeDefined(); // held under legalHold survives too (was the 🔴)
    ms.putThread({ id: "t2", kind: "lesson_thread", schoolId: "s", legalHold: false, locked: false, createdAt: 0 }); // hold lifted → retention applies again
    expect(ms.purge(now)).toBe(2);
    expect(ms.messageById("ev")).toBeUndefined();
    expect(ms.messageById("s2")).toBeUndefined();
    // 🟡 claude #98: a message with a report still under review (open/frozen)
    // survives — purge may not dispose of undecided evidence; once the report
    // is resolved, normal retention applies
    ms.putMessage({ id: "r-open", threadId: "t1", authorUserId: "u", body: "x", status: "held", flags: [], createdAt: now - 91 * 86400_000 });
    ms.putReport({ id: "rp1", messageId: "r-open", byUserId: "u2", reason: "spam", status: "open", createdAt: now - 80 * 86400_000 });
    ms.putMessage({ id: "r-done", threadId: "t1", authorUserId: "u", body: "x", status: "held", flags: [], createdAt: now - 91 * 86400_000 });
    ms.putReport({ id: "rp2", messageId: "r-done", byUserId: "u2", reason: "spam", status: "resolved", createdAt: now - 80 * 86400_000 });
    expect(ms.purge(now)).toBe(1);
    expect(ms.messageById("r-open")).toBeDefined(); // open report = undecided → kept
    expect(ms.messageById("r-done")).toBeUndefined(); // resolved → normal retention
    ms.putReport({ id: "rp1", messageId: "r-open", byUserId: "u2", reason: "spam", status: "resolved", createdAt: now - 80 * 86400_000 }); // moderator decides → releases the anchor
    expect(ms.purge(now)).toBe(1);
    expect(ms.messageById("r-open")).toBeUndefined();
  });
  it("message bodies are never in outbound sync (class-server-only data)", async () => {
    const w = await mkWorld();
    const lt = (await (await post("/msg/threads/lesson", { classId: w.cls.id, courseId: "c8", lessonId: "l1" }, w.teachers[0]!.token)).json()).thread;
    await post(`/msg/threads/${lt.id}/messages`, { body: "secret body" }, w.student.token);
    const out = outboundManifest(w.school, [], [{ userId: w.student.userId, classId: w.cls.id, alias: "Asha" }]);
    expect(JSON.stringify(out)).not.toContain("secret body");
    expect(JSON.stringify(out)).not.toContain("messages");
  });
});
