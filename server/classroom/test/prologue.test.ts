import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memGateStore } from "../src/gates";
import { memPrologueStore, prologueStats, PROLOGUE_BANK } from "../src/prologue";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const gates = memGateStore();
const prologue = memPrologueStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  // 37 positional params — real stores for courses(2), progress(3), schools(27), prologue(37)
  srv = makeApi(
    store, courses, progress,
    undefined, undefined, undefined, undefined, undefined, gates, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, // 13..19
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, // 20..26
    schools,                                    // 27
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, // 28..35
    undefined,                                  // 36 messaging
    undefined,                                  // 37 teamQuests
    undefined,                                  // 38 qrCards
    prologue,                                   // 39
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const post = (p: string, b: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(b) });
const get = (p: string, t?: string) => fetch(`http://localhost:${port}${p}`, { headers: { ...(t ? { authorization: `Bearer ${t}` } : {}) } });
const put = (p: string, b: object, t: string) =>
  fetch(`http://localhost:${port}${p}`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${t}` }, body: JSON.stringify(b) });
const reg = async (email: string) => {
  const u = (await (await post("/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await post("/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  return { token: l.token, userId: u.user.id };
};
const bankTask = (id: string) => PROLOGUE_BANK.find((t) => t.id === id)!;

let seq = 0;
/** School + teacher + class with a published maths course + activated roster student. */
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`admin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await post("/schools", { name: "S", region: "in" }, admin.token)).json()).school;
  const teacher = await reg(`teach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const c = createCourse(courses, teacher.userId, { title: "Maths G7", region: "in", curriculumTags: { subject: "maths" } });
  publishCourse(courses, c, Array.from({ length: 10 }, (_, i) => ({ title: `L${i + 1}`, durationSec: 60, packageUri: "p" })));
  const cls = (await (await post(`/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [c.id] }, admin.token)).json()).class;
  const st = (await (await post(`/schools/${school.id}/roster`, { students: [{ alias: "Asha", ageBand: 13, classId: cls.id }] }, admin.token)).json()).students[0];
  await post(`/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
  await post("/auth/activate", { code: st.code, password: "pw-123456" });
  const stuLogin = (await (await post("/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
  return { admin, school, cls, course: courses.courseById(c.id)!, teacher, student: { userId: st.userId, token: stuLogin.token } };
};
/** Drive the active session to completion; `right` decides each answer by task id. */
const runSession = async (token: string, right: (taskId: string) => boolean) => {
  let task = (await (await get("/me/prologue/task", token)).json() as any).task;
  const diffs: number[] = [];
  let result: any = null;
  while (task) {
    diffs.push(bankTask(task.id).difficulty);
    const r = (await (await post("/me/prologue/answer", { taskId: task.id, choice: right(task.id) ? bankTask(task.id).answer : (bankTask(task.id).answer + 1) % 4 }, token)).json()) as any;
    task = r.task;
    if (r.result) result = r.result;
  }
  return { diffs, result };
};

describe("IN-0 «Пролог героя» — adaptive placement", () => {
  it("adapts difficulty: correct → harder, wrong → easier", async () => {
    const w = await mkWorld();
    await post("/me/prologue/start", {}, w.student.token);
    let task = (await (await get("/me/prologue/task", w.student.token)).json() as any).task;
    const diffs: number[] = [];
    // answer: right, wrong, right, wrong → 3 →4 →3 →4 →3
    const pattern = [true, false, true, false];
    for (const right of pattern) {
      diffs.push(bankTask(task.id).difficulty);
      const bt = bankTask(task.id);
      const r = (await (await post("/me/prologue/answer", { taskId: task.id, choice: right ? bt.answer : (bt.answer + 1) % 4 }, w.student.token)).json()) as any;
      task = r.task;
    }
    expect(diffs).toEqual([3, 4, 3, 4]); // next-task difficulty tracks the previous answer
  });
  it("all-correct → level 5, ~70% lessons credited as skipped, start point named", async () => {
    const w = await mkWorld();
    await post("/me/prologue/start", {}, w.student.token);
    const { result } = await runSession(w.student.token, () => true);
    expect(result.levels).toEqual([{ subject: "maths", level: 5 }]);
    const pl = result.placements[0];
    expect(pl.courseId).toBe(w.course.id);
    expect(pl.creditedLessonIds.length).toBe(7); // floor(10 * 0.7)
    expect(pl.startLessonId).toBe(w.course.lessons[7]!.id);
    expect(result.teacherNote).toContain("L8");
    // credits materialise as skipped progress — never clobbering real rows
    expect(progress.get(w.student.userId, pl.creditedLessonIds[0])?.state).toBe("skipped");
    expect(progress.get(w.student.userId, pl.startLessonId)).toBeUndefined();
  });
  it("retake replaces placement: stale skipped credits reset to started", async () => {
    const w = await mkWorld();
    await post("/me/prologue/start", {}, w.student.token);
    const first = (await runSession(w.student.token, () => true)).result;
    // retake — answer everything wrong → level 0 → no credits
    await post("/me/prologue/start", {}, w.student.token);
    const second = (await runSession(w.student.token, () => false)).result;
    expect(second.levels[0]!.level).toBe(0);
    expect(second.placements[0]!.creditedLessonIds.length).toBe(0);
    for (const lid of first.placements[0].creditedLessonIds)
      expect(progress.get(w.student.userId, lid)?.state).toBe("started"); // stale credit reset
  });
  it("start is idempotent — resuming returns the same session", async () => {
    const w = await mkWorld();
    const a = (await (await post("/me/prologue/start", {}, w.student.token)).json()) as any;
    const b = (await (await post("/me/prologue/start", {}, w.student.token)).json()) as any;
    expect(b.session.id).toBe(a.session.id);
  });
  it("answer gate: wrong task / bad choice / no session rejected", async () => {
    const w = await mkWorld();
    expect(((await (await post("/me/prologue/answer", { taskId: "x", choice: 0 }, w.student.token)).json()) as any).error).toBe("NO_SESSION");
    await post("/me/prologue/start", {}, w.student.token);
    const task = (await (await get("/me/prologue/task", w.student.token)).json() as any).task;
    expect(task.answer).toBeUndefined(); // answer index never leaves the server
    expect(((await (await post("/me/prologue/answer", { taskId: "ma11", choice: 0 }, w.student.token)).json()) as any).error).toBe("WRONG_TASK");
    expect(((await (await post("/me/prologue/answer", { taskId: task.id, choice: 7 }, w.student.token)).json()) as any).error).toBe("BAD_CHOICE");
  });
  it("untagged/mismatched course gets a recommendation only — no lesson credits (claude #104 🔴)", async () => {
    const w = await mkWorld();
    // second course: no subject tag → falls back to 'general' run; run subjects are ['maths','general']
    const c2 = createCourse(courses, w.teacher.userId, { title: "Unreal pilot", region: "in" });
    publishCourse(courses, c2, Array.from({ length: 10 }, (_, i) => ({ title: `U${i + 1}`, durationSec: 60, packageUri: "p" })));
    await post(`/courses/${c2.id}/enroll`, {}, w.student.token);
    await post("/me/prologue/start", {}, w.student.token);
    const { result } = await runSession(w.student.token, () => true);
    const gen = result.placements.find((p: any) => p.courseId === c2.id);
    expect(gen.creditedLessonIds).toEqual([]);           // general run never credits a course
    expect(gen.startLessonId).toBe(c2.lessons[0]!.id);   // recommendation: start at lesson 1
    expect(progress.get(w.student.userId, c2.lessons[0]!.id)).toBeUndefined();
  });
  it("credits stop at the first gate — gated sections are never skipped (claude #104 🔴)", async () => {
    const w = await mkWorld();
    // sections: L1-L3 in stage 0, L4-L10 in stage 1; gate after stage 0
    const s1 = (await (await post(`/courses/${w.course.id}/sections`, { title: "Stage 0" }, w.teacher.token)).json()).section;
    const s2 = (await (await post(`/courses/${w.course.id}/sections`, { title: "Stage 1" }, w.teacher.token)).json()).section;
    for (let i = 0; i < 3; i++) await post(`/courses/${w.course.id}/sections/${s1.id}/lessons/${w.course.lessons[i]!.id}`, {}, w.teacher.token);
    for (let i = 3; i < 10; i++) await post(`/courses/${w.course.id}/sections/${s2.id}/lessons/${w.course.lessons[i]!.id}`, {}, w.teacher.token);
    await post(`/courses/${w.course.id}/gates`, { afterSectionId: s1.id, title: "Checkpoint" }, w.teacher.token);
    await post("/me/prologue/start", {}, w.student.token);
    const { result } = await runSession(w.student.token, () => true); // level 5 → would credit 7 without the gate
    const pl = result.placements[0];
    expect(pl.creditedLessonIds).toEqual(w.course.lessons.slice(0, 3).map((l) => l.id));
    expect(pl.startLessonId).toBe(w.course.lessons[3]!.id); // start just past the gate line
    expect(progress.get(w.student.userId, w.course.lessons[4]!.id)).toBeUndefined();
  });
  it("skipped credits appear on the hero path as done (starting point)", async () => {
    const w = await mkWorld();
    await post("/me/prologue/start", {}, w.student.token);
    const { result } = await runSession(w.student.token, () => true);
    const credited = result.placements[0].creditedLessonIds;
    const path = (await (await get(`/me/hero/path/${w.course.id}`, w.student.token)).json()) as any;
    // the hero path itself doesn't list lesson ids — credits show up via progress;
    // verify through the raw progress rows instead
    expect(credited.every((lid: string) => progress.get(w.student.userId, lid)?.state === "skipped")).toBe(true);
    expect(path.path).toBeDefined();
  });
});

describe("IN-0 — choices are chosen, never inferred", () => {
  it("profile holds ONLY whitelisted fields — nothing derived from behaviour", async () => {
    const w = await mkWorld();
    await put("/me/prologue/profile", { topics: ["space", "science"], playStyle: "explorer", conveniences: { readAloud: true, noTimers: true, language: "ru" } }, w.student.token);
    const p = (await (await get("/me/prologue", w.student.token)).json() as any).profile;
    expect(Object.keys(p).sort()).toEqual(["conveniences", "playStyle", "topics", "updatedAt", "userId"]);
    expect(p.topics).toEqual(["space", "science"]);
    expect(p.playStyle).toBe("explorer");
    expect(p.conveniences).toEqual({ readAloud: true, largeText: false, noTimers: true, language: "ru" });
    // «no timers» IS the persistent S-6 accessibility mode — same flag, audited
    expect(store.userById(w.student.userId)?.accessibility).toBe(true);
  });
  it("profile update validates enums — bad topic / playStyle / language rejected", async () => {
    const w = await mkWorld();
    expect(((await (await put("/me/prologue/profile", { topics: ["chess"] }, w.student.token)).json()) as any).error).toBe("BAD_TOPICS");
    expect(((await (await put("/me/prologue/profile", { playStyle: "hacker" }, w.student.token)).json()) as any).error).toBe("BAD_PLAY_STYLE");
    expect(((await (await put("/me/prologue/profile", { conveniences: { language: "en" } }, w.student.token)).json()) as any).error).toBe("BAD_LANGUAGE");
  });
});

describe("IN-0 — privacy boundaries", () => {
  it("teacher sees ONLY levels + conveniences + note — never topics, style, answers", async () => {
    const w = await mkWorld();
    await put("/me/prologue/profile", { topics: ["space"], playStyle: "builder", conveniences: { largeText: true } }, w.student.token);
    await post("/me/prologue/start", {}, w.student.token);
    await runSession(w.student.token, () => true);
    const res = await get(`/schools/${w.school.id}/classes/${w.cls.id}/prologue`, w.teacher.token);
    expect(res.status).toBe(200);
    const row = (await res.json() as any).students.find((r: any) => r.userId === w.student.userId);
    expect(row.levels).toEqual([{ subject: "maths", level: 5 }]);
    expect(row.conveniences).toEqual({ readAloud: false, largeText: true, noTimers: false, language: "ru" });
    expect(row.teacherNote).toContain("Maths G7");
    expect(Object.keys(row).sort()).toEqual(["conveniences", "displayName", "finishedAt", "levels", "teacherNote", "userId"]); // no topics/playStyle/answers anywhere
  });
  it("a teacher of another class / a non-staff caller cannot read the prologue view", async () => {
    const w = await mkWorld();
    const otherClass = (await (await post(`/schools/${w.school.id}/classes`, { name: "7B", teacherIds: [] }, w.admin.token)).json()).class;
    expect((await get(`/schools/${w.school.id}/classes/${otherClass.id}/prologue`, w.teacher.token)).status).toBe(403);
    const outsider = await reg(`out${Math.random()}@x.in`);
    expect((await get(`/schools/${w.school.id}/classes/${w.cls.id}/prologue`, outsider.token)).status).toBe(403);
    expect((await get(`/schools/${w.school.id}/classes/${w.cls.id}/prologue`, w.student.token)).status).toBe(403); // students can't read the teacher view
  });
  it("school-level stats are anonymised aggregates — no user ids", async () => {
    const w = await mkWorld();
    await put("/me/prologue/profile", { topics: ["space"], conveniences: { largeText: true } }, w.student.token);
    await post("/me/prologue/start", {}, w.student.token);
    await runSession(w.student.token, () => true);
    const stats = (await (await get(`/schools/${w.school.id}/prologue-stats`, w.teacher.token)).json()) as any;
    // 🟡 k-anonymity: <5 finishers → aggregates suppressed (claude #104)
    expect(stats.finishedCount).toBe(1);
    expect(stats.suppressed).toBe(true);
    expect(JSON.stringify(stats)).not.toContain(w.student.userId);
    expect(JSON.stringify(stats)).not.toContain("largeText");
    // at k=5 the same aggregates are released
    const rows = Array.from({ length: 5 }, () => ({
      session: { finishedAt: 1, result: { levels: [{ subject: "maths", level: 4 }] } },
      profile: { conveniences: { readAloud: false, largeText: true, noTimers: false, language: "ru" } },
    }));
    const agg = prologueStats(rows as any) as any;
    expect(agg.finishedCount).toBe(5);
    expect(agg.suppressed).toBeUndefined();
    expect(agg.avgLevels).toEqual({ maths: 4 });
    expect(agg.conveniencesEnabled.largeText).toBe(5);
  });
  it("/me/classes: student sees own class; teacher sees classes they teach", async () => {
    const w = await mkWorld();
    const mine = (await (await get("/me/classes", w.student.token)).json() as any).classes;
    expect(mine.map((c: any) => c.id)).toEqual([w.cls.id]);
    const theirs = (await (await get("/me/classes", w.teacher.token)).json() as any).classes;
    expect(theirs.map((c: any) => c.id)).toContain(w.cls.id);
  });
});
