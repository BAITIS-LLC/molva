import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";

/**
 * DEMO_MODE=1 passwordless sign-in — the synthetic demo world only.
 * Allowlist = one roster student of a school flagged contractFlags.demo,
 * plus the demo teacher.
 * A student demo login enrols into every published course of the region.
 */
const store = memStore(), courses = memCourseStore(), progress = memProgressStore();
let srv: Server, port: number;
const OLD = process.env.DEMO_MODE;
beforeAll(async () => {
  process.env.DEMO_MODE = "1";
  srv = makeApi(store, courses, progress).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => { srv.close(); if (OLD === undefined) delete process.env.DEMO_MODE; else process.env.DEMO_MODE = OLD; });

const req = async (m: string, p: string, b?: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, { method: m, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
const post = (p: string, b: object, t?: string) => req("POST", p, b, t);
const get = (p: string, t?: string) => req("GET", p, undefined, t);

const PW = "demo-pass-123";
const reg = async (email: string, name: string) => {
  await post("/auth/register", { region: "in", email, displayName: name, password: PW, birthYear: 1986 });
  const l = (await (await post("/auth/login", { region: "in", email, password: PW })).json()) as any;
  return { token: l.token as string, userId: l.user.id as string };
};

async function seedDemoWorld() {
  const admin = await reg("admin@demo.in", "Demo Admin");
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await post("/schools", { name: "Sunrise School (demo)", region: "in", contractFlags: { demo: true } }, admin.token)).json()) as any;
  store.putRole({ userId: admin.userId, kind: "school_admin", scope: { schoolId: school.school.id } });
  const teacher = await reg("teacher@demo.in", "Ms. Meera (demo)");
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.school.id } });
  const cls = (await (await post(`/schools/${school.school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [] }, admin.token)).json()) as any;
  const roster = (await (await post(`/schools/${school.school.id}/roster`, { students: [{ alias: "Asha", ageBand: 13, classId: cls.class.id }] }, admin.token)).json()) as any;
  const st = roster.students[0];
  await post(`/schools/${school.school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
  await post(`/schools/${school.school.id}/consents`, { studentId: st.userId, kind: "ai_usage", formReceived: true }, admin.token);
  await post("/auth/activate", { code: st.code, password: PW });
  return { admin, teacher, schoolId: school.school.id, studentUserId: st.userId, studentEmail: `st-${st.userId}@school.local` };
}

describe("DEMO_MODE sign-in (synthetic demo world)", () => {
  it("GET /auth/demo lists the demo personas; POST issues a session without a password", async () => {
    const w = await seedDemoWorld();
    const g = (await (await get("/auth/demo")).json()) as any;
    expect(g.enabled).toBe(true);
    expect(g.personas).toHaveLength(2);
    const student = g.personas.find((p: any) => p.role === "student");
    const teacher = g.personas.find((p: any) => p.role === "teacher");
    expect(student.name).toBe("Asha");
    expect(student.email).toBe(w.studentEmail);
    expect(teacher.email).toBe("teacher@demo.in");
    expect(teacher.name).toBe("Ms. Meera (demo)");
    // student button — no password at all
    const r = await post("/auth/demo", { email: w.studentEmail });
    expect(r.status).toBe(200);
    const j = (await r.json()) as any;
    expect(j.token).toMatch(/^[0-9a-f]{64}$/);
    const me = (await (await get("/me", j.token)).json()) as any;
    expect(me.user.id).toBe(w.studentUserId);
  });

  it("student demo login enrols into EVERY published course of the region and reactivates dropped enrollments", async () => {
    // a published course the student was never enrolled into
    const c = createCourse(courses, "owner-x", { title: "Extra Science", region: "in" });
    publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "pkg://l1" }]);
    const g = (await (await get("/auth/demo")).json()) as any;
    const studentEmail = g.personas.find((p: any) => p.role === "student").email;
    const j = (await (await post("/auth/demo", { email: studentEmail })).json()) as any;
    const en = (await (await get("/enrollments", j.token)).json()) as any;
    expect(en.enrollments.some((e: any) => e.courseId === c.id && e.status === "active")).toBe(true);

    // if an enrollment was previously dropped, demo login reactivates it
    const ex = courses.enrollmentOf(j.user.id, c.id)!;
    courses.putEnrollment({ ...ex, status: "dropped" });
    await post("/auth/demo", { email: studentEmail });
    expect(courses.enrollmentOf(j.user.id, c.id)?.status).toBe("active");
  });

  it("the demo teacher gets a session; the admin does not", async () => {
    const r = await post("/auth/demo", { email: "teacher@demo.in" });
    expect(r.status).toBe(200);
    const j = (await r.json()) as any;
    const me = (await (await get("/me", j.token)).json()) as any;
    expect(me.user.email).toBe("teacher@demo.in");
    expect(me.user.displayName).toBe("Ms. Meera (demo)");
    expect((await post("/auth/demo", { email: "admin@demo.in" })).status).toBe(403);
  });

  it("non-personas are refused: self-registered @demo.in lookalike, normal user, unknown email", async () => {
    // lookalike: a real registered account that merely shares the suffix
    await reg("evil@demo.in", "Not Demo");
    expect((await post("/auth/demo", { email: "evil@demo.in" })).status).toBe(403);
    expect((await post("/auth/demo", { email: "ghost@demo.in" })).status).toBe(403);
    await reg("normal@x.in", "Normal");
    expect((await post("/auth/demo", { email: "normal@x.in" })).status).toBe(403);
    // a student of a NON-demo school is not a demo persona either
    const admin = await reg("real-admin@x.in", "RA");
    store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
    const school = (await (await post("/schools", { name: "Real School", region: "in" }, admin.token)).json()) as any;
    const roster = (await (await post(`/schools/${school.school.id}/roster`, { students: [{ alias: "Real", ageBand: 14 }] }, admin.token)).json()) as any;
    expect((await post("/auth/demo", { email: `st-${roster.students[0].userId}@school.local` })).status).toBe(403);
  });

  it("DEMO_MODE off: GET reports disabled, POST is 404", async () => {
    process.env.DEMO_MODE = "0";
    const g = (await (await get("/auth/demo")).json()) as any;
    expect(g.enabled).toBe(false);
    expect((await post("/auth/demo", { email: "teacher@demo.in" })).status).toBe(404);
    process.env.DEMO_MODE = "1";
  });
});
