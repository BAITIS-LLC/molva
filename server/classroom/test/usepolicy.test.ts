import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memUseStore, useDayFor } from "../src/usepolicy";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const use = memUseStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, courses, progress,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined,
    undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined,
    undefined,
    schools,            // 27
    undefined, undefined, undefined,
    undefined,
    undefined, undefined, undefined,
    undefined,
    undefined,          // 36 messaging
    undefined,          // 37 teamQuests
    undefined,          // 38 qrCards
    undefined,          // 39 prologue
    undefined,          // 40 squad
    undefined,          // 41 dungeons
    use,                // 42 use
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (method: string, p: string, b?: object, t?: string) => {
  const r = await fetch(`http://localhost:${port}${p}`, {
    method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    body: b ? JSON.stringify(b) : null,
  });
  return { status: r.status, json: (await r.json()) as any };
};
const reg = async (email: string) => {
  const u = await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 });
  const l = await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" });
  return { token: l.json.token as string, userId: u.json.user.id as string };
};

let seq = 0;
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`upadmin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).json.school;
  const teacher = await reg(`upteach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const cls = (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [] }, admin.token)).json.class;
  const st = (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias: "Asha", ageBand: 13, classId: cls.id }] }, admin.token)).json.students[0];
  await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
  await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
  const l = await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" });
  return { admin, school, cls, teacher, student: { userId: st.userId, token: l.json.token } };
};

describe("IN-12 «Здоровое использование» — soft limits + break reminders", () => {
  it("policy set by school_admin only, validated; beats accrue; suggestions advisory; streak resets after a gap", async () => {
    const w = await mkWorld();
    const url = `/schools/${w.school.id}/use-policy`;

    // negatives: student/teacher can't set it; bad values refused
    expect((await req("PUT", url, { policy: { dailyLimitMin: 60, breakAfterMin: 20 } }, w.student.token)).status).toBe(403);
    expect((await req("PUT", url, { policy: { dailyLimitMin: 60, breakAfterMin: 20 } }, w.teacher.token)).status).toBe(403);
    expect((await req("PUT", url, { policy: { dailyLimitMin: 5, breakAfterMin: 20 } }, w.admin.token)).json).toMatchObject({ error: "BAD_LIMIT" });
    expect((await req("PUT", url, { policy: { dailyLimitMin: 60, breakAfterMin: 300 } }, w.admin.token)).json).toMatchObject({ error: "BAD_BREAK" });

    // school_admin of THIS school (admin is platform_admin here; also grant a school_admin)
    store.putRole({ userId: w.admin.userId, kind: "school_admin", scope: { schoolId: w.school.id } });
    const ok = await req("PUT", url, { policy: { dailyLimitMin: 15, breakAfterMin: 5 } }, w.admin.token);
    expect(ok.status).toBe(200);
    expect(ok.json.school.usePolicy).toMatchObject({ dailyLimitMin: 15, breakAfterMin: 5 });

    // student sees the policy + counters
    const p0 = await req("GET", "/me/use-policy", undefined, w.student.token);
    expect(p0.json.policy).toMatchObject({ dailyLimitMin: 15, breakAfterMin: 5 });
    expect(p0.json.suggestBreak).toBe(false);

    // beats accumulate: 5 consecutive min → suggestBreak fires, still 200 (soft)
    const b2 = await req("POST", "/me/use/beat", { seconds: 300 }, w.student.token);
    expect(b2.status).toBe(200);
    expect(b2.json.streakMin).toBe(5);
    expect(b2.json.suggestBreak).toBe(true);  // advisory — not a block
    expect(b2.json.suggestStop).toBe(false);
    // total over the daily limit → suggestStop, still 200
    await req("POST", "/me/use/beat", { seconds: 300 }, w.student.token);
    await req("POST", "/me/use/beat", { seconds: 300 }, w.student.token);
    const b3 = await req("POST", "/me/use/beat", { seconds: 300 }, w.student.token);
    expect(b3.status).toBe(200);
    expect(b3.json.suggestStop).toBe(true);

    // gap > 5 min → streak resets, total keeps counting
    const day = useDayFor("in"); // same key the API beats land on (region "in")
    vi.useFakeTimers();
    try {
      const base = Date.now();
      use.beat(w.student.userId, day, 60);                       // streak 60s
      vi.setSystemTime(base + 6 * 60_000);                       // 6 min pause
      const after = use.beat(w.student.userId, day, 60);         // streak resets → 60s
      expect(after.streakMin).toBe(1);
      expect(after.totalMin).toBeGreaterThan(20);
    } finally { vi.useRealTimers(); }

    // non-roster user: no policy, suggestions off — feature stays silent for adults
    const adult = await reg("upadult@x.in");
    const a = await req("GET", "/me/use-policy", undefined, adult.token);
    expect(a.json.policy).toBeNull();
    expect(a.json.suggestBreak).toBe(false);

    // unauth → 401
    expect((await req("GET", "/me/use-policy")).status).toBe(401);
  });

  it("muse #116 🟡: school day by IST (not UTC); stale-day counters pruned on beat", async () => {
    const w = await mkWorld();
    // 20:00 UTC = 01:30 IST the NEXT day — the school's day boundary is IST
    expect(useDayFor("in", Date.UTC(2026, 0, 15, 20, 0, 0))).toBe("2026-01-16"); // 01:30 IST Jan-16
    expect(useDayFor("us", Date.UTC(2026, 0, 15, 6, 0, 0))).toBe("2026-01-15"); // 01:00 EST same day
    expect(useDayFor("in", Date.UTC(2026, 0, 15, 18, 29, 0))).toBe("2026-01-15"); // 23:59 IST still the 15th
    expect(useDayFor(undefined, Date.UTC(2026, 0, 15, 20, 0, 0))).toBe("2026-01-15"); // no region → UTC

    // the API counters roll onto the IST day — a beat lands in today's IST day
    const istDay = useDayFor("in");
    await req("POST", "/me/use/beat", { seconds: 60 }, w.student.token);
    expect(use.countersOf(w.student.userId, istDay).totalMin).toBe(1);

    // stale-day rows are pruned by the next beat (store keeps only "today")
    use.beat(w.student.userId, "2000-01-01", 120); // inject a stale day row
    expect(use.countersOf(w.student.userId, "2000-01-01").totalMin).toBe(2);
    await req("POST", "/me/use/beat", { seconds: 60 }, w.student.token);
    expect(use.countersOf(w.student.userId, "2000-01-01").totalMin).toBe(0);
  });
});
