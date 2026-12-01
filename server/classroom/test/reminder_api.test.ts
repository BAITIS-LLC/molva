import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, publishCourse, createCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memReminderStore } from "../src/rpg";

const store = memStore(), courses = memCourseStore(), progress = memProgressStore(), schools = memSchoolStore(), reminders = memReminderStore();
let srv: Server, port: number;
beforeAll(async () => {
  // positional: …, schools(27), classServer, tutor, heroes, quests, collection, reminders(33)
  srv = makeApi(store, courses, progress, undefined as never, {}, undefined as never, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, schools, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, reminders).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (m: string, p: string, b: object | undefined, t?: string) =>
  fetch(`http://localhost:${port}${p}`, { method: m, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
const post = (p: string, b: object, t?: string) => req("POST", p, b, t);
const put = (p: string, b: object, t?: string) => req("PUT", p, b, t);
const get = (p: string, t: string) => req("GET", p, undefined, t);

const mkAdmin = async (email: string) => {
  const u = (await (await post("/auth/register", { region: "in", email, displayName: "A", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await post("/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  store.putRole({ userId: u.user.id, kind: "platform_admin", scope: {} });
  return { token: l.token, userId: u.user.id };
};
const mkStudent = async (adminToken: string, schoolId: string, alias = "Asha") => {
  const st = (await (await post(`/schools/${schoolId}/roster`, { students: [{ alias, ageBand: 13 }] }, adminToken)).json()) as any;
  await post(`/schools/${schoolId}/consents`, { studentId: st.students[0].userId, kind: "base", formReceived: true }, adminToken);
  const act = (await (await post("/auth/activate", { code: st.students[0].code, password: "pw-123456" })).json()) as any;
  return { token: act.token, userId: st.students[0].userId };
};

describe("S-8 reminder delivery through the API (muse #87)", () => {
  it("school reminder policy is settable by school_admin and blocks delivery end-to-end", async () => {
    const admin = await mkAdmin("ra1@x.in");
    const school = (await (await post("/schools", { name: "KV-9", region: "in" }, admin.token)).json()) as any;
    const st = await mkStudent(admin.token, school.school.id);
    // student opts in: every day at 00:00 so only policy/quiet/cap can block
    await put("/me/reminders", { reminder: { enabled: true, days: [0, 1, 2, 3, 4, 5, 6], timeLocal: "00:00" } }, st.token);
    const first = (await (await get("/me/reminders/next", st.token)).json()) as any;
    expect(first.allowed).toBe(true);
    expect(first.message.tone).toBe("first_greeting"); // zero progress — not "welcome back" (muse #87 🟡)
    // school blocks reminders
    const r = await put(`/schools/${school.school.id}/reminder-policy`, { policy: { allowed: false } }, admin.token);
    expect(r.status).toBe(200);
    const blocked = (await (await get("/me/reminders/next", st.token)).json()) as any;
    expect(blocked).toMatchObject({ allowed: false, reason: "school_blocked", message: null });
    // un-block with a 1/day cap — the earlier delivery already counts (journal is real)
    await put(`/schools/${school.school.id}/reminder-policy`, { policy: { allowed: true, maxPerDay: 1 } }, admin.token);
    const capped = (await (await get("/me/reminders/next", st.token)).json()) as any;
    expect(capped.reason).toBe("daily_cap");
    // raise cap → delivery allowed again (and logged)
    await put(`/schools/${school.school.id}/reminder-policy`, { policy: { allowed: true, maxPerDay: 3 } }, admin.token);
    const allowed = (await (await get("/me/reminders/next", st.token)).json()) as any;
    expect(allowed.allowed).toBe(true);
    expect(allowed.sentToday).toBeGreaterThanOrEqual(2);
  });
  it("non-staff cannot set policy; BAD_POLICY on malformed quiet hours", async () => {
    const admin = await mkAdmin("ra2@x.in");
    const school = (await (await post("/schools", { name: "KV-10", region: "in" }, admin.token)).json()) as any;
    const st = await mkStudent(admin.token, school.school.id);
    expect((await put(`/schools/${school.school.id}/reminder-policy`, { policy: { allowed: false } }, st.token)).status).toBe(403);
    expect((await put(`/schools/${school.school.id}/reminder-policy`, { policy: { quietFrom: "9pm" } }, admin.token)).status).toBe(400);
  });
  it("schedule enforced: off-day prefs refuse; nextLessonTitle comes from the real course", async () => {
    const admin = await mkAdmin("ra3@x.in");
    const school = (await (await post("/schools", { name: "KV-11", region: "in" }, admin.token)).json()) as any;
    const st = await mkStudent(admin.token, school.school.id);
    const c = createCourse(courses, st.userId, { title: "Maths 7", region: "in" });
    publishCourse(courses, c, [{ title: "Fractions intro", durationSec: 300, packageUri: "pkg://l1" }, { title: "Decimals", durationSec: 300, packageUri: "pkg://l2" }]);
    const today = new Date(Date.now() + 330 * 60000).getUTCDay();
    await put("/me/reminders", { reminder: { enabled: true, days: [(today + 1) % 7], timeLocal: "00:00" } }, st.token);
    const off = (await (await get("/me/reminders/next", st.token)).json()) as any;
    expect(off.reason).toBe("not_today");
    await put("/me/reminders", { reminder: { enabled: true, days: [today], timeLocal: "00:00" } }, st.token);
    // progress on lesson 1 → next unfinished lesson title personalises the text
    progress.put({ id: "p1", userId: st.userId, courseId: c.id, lessonId: (courses.courseById(c.id)!.lessons[0]!).id, state: "watched", quizScore: null, positionSec: 0, updatedAt: Date.now() });
    const msg = (await (await get("/me/reminders/next", st.token)).json()) as any;
    expect(msg.message.text).toContain("Decimals");
  });
});

describe("🔴 reminder userId IDOR guard", () => {
  it("PUT /me/reminders ignores a foreign userId in the body — writes only the caller's record", async () => {
    const admin = await mkAdmin("idor@x.in");
    const school = (await (await post("/schools", { name: "KV-12", region: "in" }, admin.token)).json()) as any;
    const a = await mkStudent(admin.token, school.school.id);
    const bU = await mkStudent(admin.token, school.school.id, "Bala");
    // A tries to write reminder prefs for B via a body-supplied userId
    const r = await put("/me/reminders", { reminder: { userId: bU.userId, enabled: true, days: [1, 2, 3], timeLocal: "09:00" } }, a.token);
    expect(r.status).toBe(200);
    const own = (await (await get("/me/reminders", a.token)).json()) as any;
    expect(own.reminder.userId).toBe(a.userId);
    expect(own.reminder.enabled).toBe(true);
    const victimRes = await get("/me/reminders", bU.token);
    const victim = (await victimRes.json()) as any;
    if (victimRes.status !== 200) throw new Error(`victim GET ${victimRes.status} ${JSON.stringify(victim)}`);
    expect(victim.reminder.enabled).toBe(false); // B untouched — opt-out default intact
    expect(reminders.get(bU.userId).enabled).toBe(false);
    // whitelist drops unknown keys entirely
    const r2 = await put("/me/reminders", { reminder: { enabled: true, days: [2], timeLocal: "08:30", tzOffsetMin: 0, injected: "x" } }, a.token);
    expect((await r2.json() as any).reminder.days).toEqual([2]);
    // claude #97 🟡: days:"x" must 400 BAD_REMINDER, not crash .some → 500
    const r3 = await put("/me/reminders", { reminder: { enabled: true, days: "x", timeLocal: "08:30" } }, a.token);
    expect(r3.status).toBe(400);
    expect((await r3.json() as any).error).toBe("BAD_REMINDER");
  });
});
