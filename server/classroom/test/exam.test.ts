import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, publishCourse, createCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memExamStore } from "../src/exam";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(), exams = memExamStore();
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, exams).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const post = (p: string, b: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(b),
  });
const loginTok = async (email: string) =>
  (await (await post("/auth/login", { region: "us", email, password: "pw123456" })).json()).token as string;
const ADULT = { region: "us", password: "pw123456", birthYear: 1990, birthMonth: 3, };
const mkTeacher = async (email: string) => {
  const r = await (await post("/auth/register", { ...ADULT, email, displayName: email, roles: ["teacher"] })).json();
  users.putRole({ userId: r.user.id, kind: "teacher", scope: {} });
  return { id: r.user.id as string, token: await loginTok(email) };
};
const mkStudent = async (email: string) => {
  const r = await (await post("/auth/register", { ...ADULT, email, displayName: email })).json();
  return { id: r.user.id as string, token: await loginTok(email) };
};
const mkCourse = (ownerId: string, title: string) => {
  const c = createCourse(courses, ownerId, { title, region: "us" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "mem://pkg" }]);
  return c;
};
const CRITERIA = [
  { id: "composition", label: "Composition", max: 40 },
  { id: "lighting", label: "Lighting", max: 30 },
  { id: "collision", label: "Collision integrity", max: 30, critical: true },
];

describe("P-3 exam", () => {
  it("critical criterion fails the attempt even when the sum passes the threshold", async () => {
    const t = await mkTeacher("tx1@b.c"), s = await mkStudent("sx1@b.c");
    const c = mkCourse(t.id, "L");
    await post(`/courses/${c.id}/enroll`, {}, s.token);
    const e = (await (await post(`/courses/${c.id}/exams`, { title: "Final", criteria: CRITERIA, passScore: 70 }, t.token)).json()).exam;
    // 35+40... total 85 ≥ 70 BUT collision (critical, max 30) scored 0 → failed
    const a = await post(`/exams/${e.id}/attempts`, { userId: s.id, scores: { composition: 40, lighting: 30, collision: 0 } }, t.token);
    const att = (await a.json()).attempt;
    expect(att.total).toBe(70);
    expect(att.criticalFailed).toEqual(["collision"]);
    expect(att.passed).toBe(false);
    // all critical satisfied + sum ≥ 70 → passed
    const a2 = await post(`/exams/${e.id}/attempts`, { userId: s.id, scores: { composition: 40, lighting: 30, collision: 30 } }, t.token);
    const att2 = (await a2.json()).attempt;
    expect(att2.passed).toBe(true);
    // below threshold even with criticals → failed
    const a3 = await post(`/exams/${e.id}/attempts`, { userId: s.id, scores: { composition: 10, lighting: 10, collision: 30 } }, t.token);
    expect((await a3.json()).attempt.passed).toBe(false);
  });

  it("🔴 students can't grade themselves; non-owner teacher can't grade either", async () => {
    const t = await mkTeacher("tx2@b.c"), evil = await mkTeacher("tevilx2@b.c"), s = await mkStudent("sx2@b.c");
    const c = mkCourse(t.id, "L");
    await post(`/courses/${c.id}/enroll`, {}, s.token);
    const e = (await (await post(`/courses/${c.id}/exams`, { title: "Final", criteria: CRITERIA, passScore: 70 }, t.token)).json()).exam;
    expect((await post(`/exams/${e.id}/attempts`, { userId: s.id, scores: {} }, s.token)).status).toBe(404);
    expect((await post(`/exams/${e.id}/attempts`, { userId: s.id, scores: {} }, evil.token)).status).toBe(404);
    expect((await post(`/exams/${e.id}/attempts`, { userId: s.id, scores: {} })).status).toBe(401);
    // can't grade a non-enrolled student
    const s2 = await mkStudent("sx2b@b.c");
    expect((await post(`/exams/${e.id}/attempts`, { userId: s2.id, scores: {} }, t.token)).status).toBe(403);
  });

  it("minPass override: critical with minPass < max passes at minPass but not below", async () => {
    const t = await mkTeacher("tx3@b.c"), s = await mkStudent("sx3@b.c");
    const c = mkCourse(t.id, "L");
    await post(`/courses/${c.id}/enroll`, {}, s.token);
    const criteria = [
      { id: "a", label: "A", max: 50 },
      { id: "b", label: "B", max: 50, critical: true, minPass: 25 },
    ];
    const e = (await (await post(`/courses/${c.id}/exams`, { title: "E", criteria, passScore: 70 }, t.token)).json()).exam;
    const a1 = await post(`/exams/${e.id}/attempts`, { userId: s.id, scores: { a: 50, b: 25 } }, t.token);
    expect((await a1.json()).attempt.passed).toBe(true);
    const a2 = await post(`/exams/${e.id}/attempts`, { userId: s.id, scores: { a: 50, b: 24 } }, t.token);
    const att2 = (await a2.json()).attempt;
    expect(att2.passed).toBe(false);
    expect(att2.criticalFailed).toEqual(["b"]);
  });

  it("empty criteria → NO_RUBRIC; non-positive threshold → BAD_THRESHOLD", async () => {
    const t = await mkTeacher("tx4@b.c");
    const c = mkCourse(t.id, "L");
    expect((await post(`/courses/${c.id}/exams`, { title: "E", criteria: [], passScore: 70 }, t.token)).status).toBe(400);
    expect((await post(`/courses/${c.id}/exams`, { title: "E", criteria: CRITERIA, passScore: 0 }, t.token)).status).toBe(400);
  });
});
