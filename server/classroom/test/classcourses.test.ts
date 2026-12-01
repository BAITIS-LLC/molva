import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memAuditStore } from "../src/obs";

// V-4 «Автоназначение курсов класса»: class courses reach roster students without «Enroll».
const store = memStore(), courses = memCourseStore(), progress = memProgressStore(), schools = memSchoolStore(), audit = memAuditStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  const u = undefined;
  srv = makeApi(store, courses, progress, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, u, audit, u, u, schools).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (m: string, p: string, b?: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, { method: m, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
const reg = async (email: string) => {
  const u = (await (await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  return { token: l.token as string, userId: u.user.id as string };
};
const pub = (owner: string, title: string) => {
  const c = createCourse(courses, owner, { title, region: "in", curriculumTags: { subject: "maths" } });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "p" }, { title: "L2", durationSec: 60, packageUri: "p" }]);
  return c.id as string;
};
let seq = 0;
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`a${n}@cc.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).json()).school;
  const teacher = await reg(`t${n}@cc.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const other = await reg(`o${n}@cc.in`);
  store.putRole({ userId: other.userId, kind: "teacher", scope: { schoolId: school.id } });
  const c1 = pub(teacher.userId, "C1"), c2 = pub(teacher.userId, "C2");
  const draft = createCourse(courses, teacher.userId, { title: "Draft", region: "in" }).id as string;
  const cls = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [c1] }, admin.token)).json()).class;
  const st = (await (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias: "Asha", ageBand: 13, classId: cls.id }] }, admin.token)).json()).students[0];
  await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
  await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
  const sl = (await (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
  return { admin, school, teacher, other, cls, c1, c2, draft, student: { userId: st.userId as string, token: sl.token as string } };
};
const myCourseIds = async (t: string) => ((await (await req("GET", "/enrollments", undefined, t)).json()) as any).enrollments.map((e: any) => e.courseId).sort();

describe("V-4 class courses → student enrollments", () => {
  it("a class course is the student's course without Enroll", async () => {
    const w = await mkWorld();
    expect(await myCourseIds(w.student.token)).toEqual([w.c1]);
  });
  it("teacher adds a course to the class → student gets it on next request; removal keeps the enrollment", async () => {
    const w = await mkWorld();
    const url = `/schools/${w.school.id}/classes/${w.cls.id}/courses`;
    const r = await req("PUT", url, { courseIds: [w.c1, w.c2] }, w.teacher.token);
    expect(r.status).toBe(200);
    expect(await myCourseIds(w.student.token)).toEqual([w.c1, w.c2].sort());
    expect((await req("PUT", url, { courseIds: [w.c2] }, w.teacher.token)).status).toBe(200);
    expect(await myCourseIds(w.student.token)).toEqual([w.c1, w.c2].sort()); // progress kept
    expect(audit.list().some((e: any) => e.action === "class.courses")).toBe(true);
  });
  it("access + validation: other teacher/student 403; draft/unknown/bad → 400", async () => {
    const w = await mkWorld();
    const url = `/schools/${w.school.id}/classes/${w.cls.id}/courses`;
    expect((await req("PUT", url, { courseIds: [w.c2] }, w.other.token)).status).toBe(403);
    expect((await req("PUT", url, { courseIds: [w.c2] }, w.student.token)).status).toBe(403);
    expect(((await (await req("PUT", url, { courseIds: [w.draft] }, w.teacher.token)).json()) as any).error).toBe("COURSE_NOT_PUBLISHED");
    expect(((await (await req("PUT", url, { courseIds: ["nope"] }, w.teacher.token)).json()) as any).error).toBe("COURSE_NOT_PUBLISHED");
    expect(((await (await req("PUT", url, { courseIds: "x" }, w.teacher.token)).json()) as any).error).toBe("BAD_COURSES");
    expect((await req("POST", url, { courseIds: [w.c2] }, w.teacher.token)).status).toBe(405);
    expect(await myCourseIds(w.student.token)).toEqual([w.c1]);
  });
  it("a student of another class does not get this class's courses", async () => {
    const w = await mkWorld();
    const cls2 = (await (await req("POST", `/schools/${w.school.id}/classes`, { name: "7B", teacherIds: [w.other.userId], courseIds: [] }, w.admin.token)).json()).class;
    const st = (await (await req("POST", `/schools/${w.school.id}/roster`, { students: [{ alias: "Ravi", ageBand: 13, classId: cls2.id }] }, w.admin.token)).json()).students[0];
    await req("POST", `/schools/${w.school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, w.admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const sl = (await (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
    expect(await myCourseIds(sl.token)).toEqual([]);
  });
});
