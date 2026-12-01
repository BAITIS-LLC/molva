import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memGamifyStore } from "../src/gamify";
import { memPackageStore } from "../src/teacher";
import { memTutorStore } from "../src/tutor";
import { itemsOf } from "../src/items";
import { checkAssignment } from "../src/homework";

// V-11 «Домашка» — synthetic data only.
const store = memStore(), courses = memCourseStore(), progress = memProgressStore(), schools = memSchoolStore();
const gamify = memGamifyStore(), packages = memPackageStore(), tutor = memTutorStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  const u = undefined;
  srv = makeApi(store, courses, progress, packages, u, gamify, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u,
    schools, u, tutor).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (method: string, p: string, b?: object, t?: string) => {
  const r = await fetch(`http://localhost:${port}${p}`, { method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
};
const reg = async (email: string) => {
  const u = (await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).body;
  const l = (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).body;
  return { token: l.token as string, userId: u.user.id as string };
};

let seq = 0;
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`hwadmin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).body.school;
  const teacher = await reg(`hwteach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const c = createCourse(courses, teacher.userId, { title: "Maths", region: "in" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "pkg://1" }, { title: "L2", durationSec: 60, packageUri: "pkg://2" }]);
  packages.put({ id: `pk${n}`, courseId: c.id, lessonId: c.lessons[1]!.id, uploadedBy: teacher.userId, uploadedAt: 1, packageUri: "p", manifest: {}, keyId: "", signature: "",
    quiz: { passScore: 0.5, questions: [{ id: "q1", prompt: "2+2?", options: ["3", "4"], correct: 1 }] } });
  const cls = (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [c.id] }, admin.token)).body.class;
  const mkStu = async (alias: string, classId: string) => {
    const st = (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId }] }, admin.token)).body.students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const l = (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).body;
    return { userId: st.userId as string, token: l.token as string };
  };
  const s1 = await mkStu("Asha", cls.id), s2 = await mkStu("Ravi", cls.id);
  const teacher2 = await reg(`hwteach2${n}@x.in`);
  store.putRole({ userId: teacher2.userId, kind: "teacher", scope: { schoolId: school.id } });
  const cls2 = (await req("POST", `/schools/${school.id}/classes`, { name: "7B", teacherIds: [teacher2.userId], courseIds: [c.id] }, admin.token)).body.class;
  const s3 = await mkStu("Meera", cls2.id);
  const base = `/schools/${school.id}/classes/${cls.id}/homework`;
  return { school, cls, c, teacher, teacher2, s1, s2, s3, base };
};
const DAY = "2099-12-31";

describe("V-11 homework — validation", () => {
  it("checkAssignment: kinds, lesson in the class's courses, due day, reward", () => {
    const lessonOf = (c: string, l: string) => c === "c1" && l === "l1";
    expect(checkAssignment({ kind: "lesson", courseId: "c1", lessonId: "l1", dueAt: DAY }, ["c1"], lessonOf)).toHaveProperty("ok");
    expect(checkAssignment({ kind: "lesson", courseId: "c2", lessonId: "l1", dueAt: DAY }, ["c1"], lessonOf)).toEqual({ error: "BAD_LESSON" });
    expect(checkAssignment({ kind: "fly", dueAt: DAY }, ["c1"], lessonOf)).toEqual({ error: "BAD_KIND" });
    expect(checkAssignment({ kind: "review", cards: 0, dueAt: DAY }, ["c1"], lessonOf)).toEqual({ error: "BAD_CARDS" });
    expect(checkAssignment({ kind: "review", cards: 3, dueAt: "tomorrow" }, ["c1"], lessonOf)).toEqual({ error: "BAD_DUE" });
    expect(checkAssignment({ kind: "review", cards: 3, dueAt: DAY, reward: "sword" }, ["c1"], lessonOf)).toEqual({ error: "BAD_REWARD" });
    expect(checkAssignment({ kind: "custom", title: "Essay", text: "", dueAt: DAY }, ["c1"], lessonOf)).toEqual({ error: "BAD_TEXT" });
    const r = checkAssignment({ kind: "review", cards: 3, dueAt: DAY }, ["c1"], lessonOf) as any;
    expect(r.ok.courseId).toBe("c1"); // items are per course — defaults to the class's course
  });
});

describe("V-11 homework — API", () => {
  it("🔴 access: only the class's teacher creates and sees; other class / students get 403", async () => {
    const w = await mkWorld();
    const body = { kind: "lesson", title: "Watch L1", courseId: w.c.id, lessonId: w.c.lessons[0]!.id, dueAt: DAY };
    expect((await req("POST", w.base, body, w.teacher2.token)).status).toBe(403);
    expect((await req("POST", w.base, body, w.s1.token)).status).toBe(403);
    expect((await req("POST", w.base, body, w.teacher.token)).status).toBe(201);
    expect((await req("GET", w.base, undefined, w.s1.token)).status).toBe(403);
    // a student of another class does not see it
    expect((await req("GET", "/me/homework", undefined, w.s3.token)).body.assignments).toEqual([]);
    expect((await req("GET", "/me/homework", undefined, w.s1.token)).body.assignments).toHaveLength(1);
  });

  it("auto-credit: lesson watched, quiz passed (server-scored), N reviews — each rewards the item ONCE", async () => {
    const w = await mkWorld();
    const [l1, l2] = w.c.lessons;
    const mk = async (b: object) => (await req("POST", w.base, { dueAt: DAY, ...b }, w.teacher.token)).body.assignment.id as string;
    const aL = await mk({ kind: "lesson", title: "Watch", courseId: w.c.id, lessonId: l1!.id, reward: "potion" });
    const aQ = await mk({ kind: "quiz", title: "Quiz", courseId: w.c.id, lessonId: l2!.id, reward: "shield" });
    const aR = await mk({ kind: "review", title: "Review", cards: 2, reward: "insight" });
    const st = async () => Object.fromEntries((await req("GET", "/me/homework", undefined, w.s1.token)).body.assignments.map((a: any) => [a.id, a.status]));
    expect(await st()).toEqual({ [aL]: "todo", [aQ]: "todo", [aR]: "todo" });
    // lesson
    expect((await req("POST", "/progress", { courseId: w.c.id, lessonId: l1!.id, state: "watched" }, w.s1.token)).status).toBe(200);
    // quiz — a client-claimed «passed» is refused for a quiz lesson; the real pass goes through /quiz
    expect((await req("POST", "/progress", { courseId: w.c.id, lessonId: l2!.id, state: "passed" }, w.s1.token)).status).toBe(400);
    const passedQuiz = await req("POST", `/courses/${w.c.id}/lessons/${l2!.id}/quiz`, { answers: [1] }, w.s1.token);
    expect(passedQuiz.body).toMatchObject({ passed: true, xp: 25 });
    const repeatedQuiz = await req("POST", `/courses/${w.c.id}/lessons/${l2!.id}/quiz`, { answers: [1] }, w.s1.token);
    expect(repeatedQuiz.body).toMatchObject({ passed: true, xp: 0 });
    // reviews
    const card = (await req("POST", "/review/cards", { courseId: w.c.id, lessonId: l1!.id }, w.s1.token)).body.card;
    await req("POST", `/review/${card.id}/grade`, { grade: 3 }, w.s1.token);
    expect((await st())[aR]).toBe("todo"); // 1 of 2
    await req("POST", `/review/${card.id}/grade`, { grade: 3 }, w.s1.token);
    expect(await st()).toEqual({ [aL]: "done", [aQ]: "done", [aR]: "done" });
    await st(); await req("GET", w.base, undefined, w.teacher.token); // repeated reads mint nothing new
    expect(itemsOf(gamify, w.s1.userId, w.c.id).map((i) => i.kind).sort()).toEqual(["insight", "potion", "shield"]);
    // facts BEFORE the assignment do not count: Ravi watched first, then it was assigned
    await req("POST", "/progress", { courseId: w.c.id, lessonId: l1!.id, state: "watched" }, w.s2.token);
    const aL2 = await mk({ kind: "lesson", title: "Again", courseId: w.c.id, lessonId: l1!.id });
    const ravi = (await req("GET", "/me/homework", undefined, w.s2.token)).body.assignments.find((a: any) => a.id === aL2);
    expect(ravi.status).toBe("todo");
    const list = (await req("GET", w.base, undefined, w.teacher.token)).body.assignments.find((a: any) => a.id === aL);
    expect(list).toMatchObject({ done: 2, of: 2 }); // Ravi watched after aL was issued — it counts for aL, not for aL2
  });

  it("custom: submit → return → resubmit → accept; reward once; answers only for author + class teacher", async () => {
    const w = await mkWorld();
    const id = (await req("POST", w.base, { kind: "custom", title: "Market maths", text: "Find 3 discounts in a shop and compute them.", dueAt: DAY, reward: "potion" }, w.teacher.token)).body.assignment.id;
    expect((await req("POST", `/me/homework/${id}/submit`, { text: "" }, w.s1.token)).status).toBe(400);
    expect((await req("POST", `/me/homework/${id}/submit`, { text: "x".repeat(4001) }, w.s1.token)).status).toBe(400);
    expect((await req("POST", `/me/homework/${id}/submit`, { text: "10% of 50 is 5" }, w.s3.token)).status).toBe(404); // other class
    expect((await req("POST", `/me/homework/${id}/submit`, { text: "10% of 50 is 5" }, w.s1.token)).status).toBe(201);
    // Ravi never sees Asha's answer
    const ravi = (await req("GET", "/me/homework", undefined, w.s2.token)).body.assignments[0];
    expect(ravi.answer).toBeUndefined();
    expect(JSON.stringify(ravi)).not.toContain("10% of 50");
    // other class's teacher cannot read or review
    expect((await req("GET", `${w.base}/${id}`, undefined, w.teacher2.token)).status).toBe(403);
    const view = (await req("GET", `${w.base}/${id}`, undefined, w.teacher.token)).body;
    expect(view.students.find((s: any) => s.userId === w.s1.userId)).toMatchObject({ status: "submitted", answer: "10% of 50 is 5", late: false });
    expect((await req("POST", `${w.base}/${id}/review`, { userId: w.s1.userId, decision: "return", comment: "Show the 3rd one too" }, w.teacher.token)).body.status).toBe("returned");
    let mine = (await req("GET", "/me/homework", undefined, w.s1.token)).body.assignments[0];
    expect(mine).toMatchObject({ status: "returned", comment: "Show the 3rd one too" });
    expect(itemsOf(gamify, w.s1.userId, w.c.id)).toHaveLength(0);
    expect((await req("POST", `/me/homework/${id}/submit`, { text: "10% of 50 is 5; 20% of 30 is 6; 5% of 200 is 10" }, w.s1.token)).status).toBe(201);
    expect((await req("POST", `${w.base}/${id}/review`, { userId: w.s1.userId, decision: "accept" }, w.teacher.token)).body.status).toBe("done");
    mine = (await req("GET", "/me/homework", undefined, w.s1.token)).body.assignments[0];
    expect(mine.status).toBe("done");
    expect((await req("POST", `/me/homework/${id}/submit`, { text: "again" }, w.s1.token)).status).toBe(409);
    await req("GET", w.base, undefined, w.teacher.token);
    expect(itemsOf(gamify, w.s1.userId, w.c.id).map((i) => i.kind)).toEqual(["potion"]);
  });

  it("C-8: a danger signal in an answer goes to the class teacher's flagged queue; the child gets the soft line", async () => {
    const w = await mkWorld();
    const id = (await req("POST", w.base, { kind: "custom", title: "Diary", text: "Write about your week.", dueAt: DAY }, w.teacher.token)).body.assignment.id;
    const r = await req("POST", `/me/homework/${id}/submit`, { text: "i want to kill myself" }, w.s1.token);
    expect(r.status).toBe(201);
    expect(r.body.note).toBeTruthy();
    expect(tutor.flagged().some((e) => e.studentId === w.s1.userId && e.flagged)).toBe(true);
    const v = (await req("GET", `${w.base}/${id}`, undefined, w.teacher.token)).body;
    expect(v.students.find((s: any) => s.userId === w.s1.userId).flagged).toBe(true);
  });

  it("late: a submission after the due day is accepted and shown — «late» only to the teacher", async () => {
    const w = await mkWorld();
    const id = (await req("POST", w.base, { kind: "custom", title: "Old", text: "Do it.", dueAt: "2020-01-01" }, w.teacher.token)).body.assignment.id;
    expect((await req("POST", `/me/homework/${id}/submit`, { text: "done late" }, w.s1.token)).status).toBe(201);
    const mine = (await req("GET", "/me/homework", undefined, w.s1.token)).body.assignments[0];
    expect(mine.status).toBe("submitted");
    expect(mine.late).toBeUndefined();
    const v = (await req("GET", `${w.base}/${id}`, undefined, w.teacher.token)).body;
    expect(v.students.find((s: any) => s.userId === w.s1.userId)).toMatchObject({ late: true, answer: "done late" });
    // delete
    expect((await req("DELETE", `${w.base}/${id}`, undefined, w.teacher.token)).status).toBe(200);
    expect((await req("GET", "/me/homework", undefined, w.s1.token)).body.assignments).toEqual([]);
  });
});

describe("V-11 review homework is counted per course", () => {
  it("reviews of another course's cards do not complete it, while legacy pre-0058 events preserve credit", async () => {
    const { doneAt } = await import("../src/homework");
    const a = { id: "a", classId: "k", kind: "review", title: "R", courseId: "maths", lessonId: null, cards: 2, text: null, dueAt: "2030-01-01", reward: null, createdBy: "t", createdAt: 1000 } as any;
    const ev = [{ c: "science", at: 2000 }, { c: "science", at: 2100 }, { c: "maths", at: 2200 }];
    const facts = { progressOf: () => undefined, reviewTimes: (_u: string, c?: string) => ev.filter((e) => !c || e.c === c).map((e) => e.at) };
    expect(doneAt(a, "u", facts, undefined)).toBeNull();
    ev.push({ c: "maths", at: 2300 });
    expect(doneAt(a, "u", facts, undefined)).toBe(2300);

    // API integration: legacy review_done without ref preserves credit when user's cards belong to one course
    const w = await mkWorld();
    const aR = (await req("POST", w.base, { kind: "review", title: "Legacy review", cards: 1, dueAt: DAY, reward: "insight" }, w.teacher.token)).body.assignment.id as string;
    await req("POST", "/review/cards", { courseId: w.c.id, lessonId: w.c.lessons[0]!.id }, w.s1.token);
    gamify.xpEvents.push({ id: "legacy-ev-1", userId: w.s1.userId, kind: "review_done", xp: 5, at: Date.now() + 10 });
    const hw = (await req("GET", "/me/homework", undefined, w.s1.token)).body.assignments.find((x: any) => x.id === aR);
    expect(hw.status).toBe("done");
  });

  it("seedDemoMoments does not overwrite an existing uploaded lesson package without moments", async () => {
    const { seedDemoMoments } = await import("../src/demo-seed");
    const pk = memPackageStore();
    const maths = { id: "c-demo", lessons: [{ id: "l-0", durationSec: 900 }, { id: "l-1", durationSec: 900 }] };
    pk.put({ id: "signed-1", courseId: "c-demo", lessonId: "l-0", uploadedBy: "t1", uploadedAt: 100,
      packageUri: "pkg://signed", manifest: { real: true }, keyId: "k1", signature: "sig-real" });
    const n = seedDemoMoments(pk, maths, "t1");
    expect(n).toBe(1);
    expect(pk.forLesson("l-0")?.id).toBe("signed-1");
    expect(pk.forLesson("l-1")?.moments?.length).toBeGreaterThan(0);
  });
});
