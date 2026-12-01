import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse, addSection, assignLessonToSection } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memBookStore, uploadBook } from "../src/books";
import { memUnitStore } from "../src/bookpipe";
import { memAssemblyStore } from "../src/bookcourse";
import { publishCheck, memNoteStore } from "../src/bookauthor";
import { programPath, programSections, courseFitsProgram, isBoard } from "../src/boards";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const books = memBookStore();
const units = memUnitStore();
const assemblies = memAssemblyStore();
const notes = memNoteStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, courses, progress,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, // 13..17 → wait: 4..16
    books, units, undefined, assemblies, undefined, notes, // 17..22 (books, units, cardStore, assemblies, tests, notes)
    undefined, undefined, undefined, undefined, // 23..26
    schools,                                               // 27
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
  const admin = await reg(`admin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).json()).school;
  const teacher = await reg(`teach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const cls = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [] }, admin.token)).json()).class;
  const st = (await (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias: "Asha", ageBand: 13, classId: cls.id }] }, admin.token)).json()).students[0];
  await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
  await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
  const stuLogin = (await (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
  return { admin, school, cls, teacher, student: { userId: st.userId, token: stuLogin.token } };
};
/** Published course with mixed common/board-tagged lessons. */
const mkCourse = (ownerId: string, tags: Record<string, string>) => {
  const c = createCourse(courses, ownerId, { title: "Maths", region: "in", curriculumTags: tags });
  const lessons = [
    { title: "Common 1", durationSec: 60, packageUri: "p" },
    { title: "CBSE only", durationSec: 60, packageUri: "p", curriculumTags: { board: "CBSE" } },
    { title: "ICSE only", durationSec: 60, packageUri: "p", curriculumTags: { board: "ICSE" } },
    { title: "Common 2", durationSec: 60, packageUri: "p" },
  ];
  publishCourse(courses, c, lessons);
  return courses.courseById(c.id)!;
};

describe("IN-1 «Пути под программу»", () => {
  it("boards list is public & stable", async () => {
    const r = await req("GET", "/boards", undefined, "x");
    const j = (await r.json()) as any;
    expect(r.status).toBe(200);
    for (const b of ["CBSE", "ICSE", "NIOS", "STATE_MH"]) expect(j.boards.map((x: any) => x.id)).toContain(b);
    expect(isBoard("CBSE")).toBe(true); expect(isBoard("cbse")).toBe(false); expect(isBoard("PSEB")).toBe(false);
  });

  it("/me gives a roster learner's class age band (the app picks the art style from it); others get null", async () => {
    const w = await mkWorld();
    const me = (await (await req("GET", "/me", undefined, w.student.token)).json()) as any;
    expect(me.user.ageBand).toBe(13);
    const t = (await (await req("GET", "/me", undefined, w.teacher.token)).json()) as any;
    expect(t.user.ageBand).toBeNull();
  });
  it("school programs: school_admin sets, bad board and non-admin rejected", async () => {
    const w = await mkWorld();
    expect((await req("PUT", `/schools/${w.school.id}/programs`, { programs: ["CBSE", "ICSE"] }, w.teacher.token)).status).toBe(403);
    expect((await req("PUT", `/schools/${w.school.id}/programs`, { programs: ["HOGWARTS"] }, w.admin.token)).status).toBe(400);
    const ok = await req("PUT", `/schools/${w.school.id}/programs`, { programs: ["CBSE", "NIOS", "CBSE"] }, w.admin.token);
    expect(ok.status).toBe(200);
    expect((await ok.json() as any).school.programs).toEqual(["CBSE", "NIOS"]);
  });

  it("student program: admin/class teacher assigns; BAD_PROGRAM / PROGRAM_NOT_OFFERED / NO_STUDENT; roster shows it", async () => {
    const w = await mkWorld();
    await req("PUT", `/schools/${w.school.id}/programs`, { programs: ["CBSE"] }, w.admin.token);
    expect((await req("PUT", `/schools/${w.school.id}/students/${w.student.userId}/program`, { program: "ICSE" }, w.admin.token)).status).toBe(400); // not offered
    expect((await req("PUT", `/schools/${w.school.id}/students/${w.student.userId}/program`, { program: "X" }, w.admin.token)).status).toBe(400);
    expect((await req("PUT", `/schools/${w.school.id}/students/nope/program`, { program: "CBSE" }, w.admin.token)).status).toBe(404);
    const teacherOther = await reg("teachOther@x.in"); // teacher, not of this class
    store.putRole({ userId: teacherOther.userId, kind: "teacher", scope: { schoolId: w.school.id } });
    expect((await req("PUT", `/schools/${w.school.id}/students/${w.student.userId}/program`, { program: "CBSE" }, teacherOther.token)).status).toBe(403);
    expect((await req("PUT", `/schools/${w.school.id}/students/${w.student.userId}/program`, { program: "CBSE" }, w.student.token)).status).toBe(403); // student can't self-assign
    const ok = await req("PUT", `/schools/${w.school.id}/students/${w.student.userId}/program`, { program: "CBSE" }, w.teacher.token);
    expect(ok.status).toBe(200);
    const roster = (await (await req("GET", `/schools/${w.school.id}/roster`, undefined, w.admin.token)).json()) as any;
    expect(roster.students.find((s: any) => s.userId === w.student.userId).program).toBe("CBSE");
    // V-7: the roster carries the student's display name (alias) for the teacher cabinet
    expect(typeof roster.students.find((s: any) => s.userId === w.student.userId).alias).toBe("string");
    expect(((await (await req("GET", "/me/classes", undefined, w.student.token)).json()) as any).program).toBe("CBSE");
  });

  it("programPath: student sees only own-board lessons; no program → all", async () => {
    const w = await mkWorld();
    const c = mkCourse(w.teacher.userId, { subject: "maths", board: "CBSE" });
    // no program yet → all four lessons
    let j = (await (await req("GET", `/courses/${c.id}`, undefined, w.student.token)).json()) as any;
    expect(j.course.lessons.map((l: any) => l.title)).toEqual(["Common 1", "CBSE only", "ICSE only", "Common 2"]);
    await req("PUT", `/schools/${w.school.id}/programs`, { programs: ["CBSE"] }, w.admin.token);
    await req("PUT", `/schools/${w.school.id}/students/${w.student.userId}/program`, { program: "CBSE" }, w.admin.token);
    j = (await (await req("GET", `/courses/${c.id}`, undefined, w.student.token)).json()) as any;
    expect(j.course.lessons.map((l: any) => l.title)).toEqual(["Common 1", "CBSE only", "Common 2"]);
    // owner always sees the whole path
    j = (await (await req("GET", `/courses/${c.id}`, undefined, w.teacher.token)).json()) as any;
    expect(j.course.lessons).toHaveLength(4);
  });

  it("sections: foreign-only sections hidden at /courses/:id and /sections (muse #105 DEBT)", async () => {
    const w = await mkWorld();
    const c = mkCourse(w.teacher.userId, { subject: "maths", board: "CBSE" });
    // Stage A: common + CBSE lessons; Stage B: only the ICSE lesson
    const sA = addSection(courses, c, "Stage: common+CBSE");
    const sB = addSection(courses, c, "Stage: ICSE only");
    assignLessonToSection(courses, c, c.lessons[0]!.id, sA.id); // Common 1
    assignLessonToSection(courses, c, c.lessons[1]!.id, sA.id); // CBSE only
    assignLessonToSection(courses, c, c.lessons[2]!.id, sB.id); // ICSE only
    // no program → both sections in both endpoints
    let j = (await (await req("GET", `/courses/${c.id}`, undefined, w.student.token)).json()) as any;
    expect(j.course.sections.map((s: any) => s.title)).toEqual(["Stage: common+CBSE", "Stage: ICSE only"]);
    await req("PUT", `/schools/${w.school.id}/programs`, { programs: ["CBSE"] }, w.admin.token);
    await req("PUT", `/schools/${w.school.id}/students/${w.student.userId}/program`, { program: "CBSE" }, w.admin.token);
    // program student: the ICSE-only section leaks nowhere
    j = (await (await req("GET", `/courses/${c.id}`, undefined, w.student.token)).json()) as any;
    expect(j.course.sections.map((s: any) => s.title)).toEqual(["Stage: common+CBSE"]);
    j = (await (await req("GET", `/courses/${c.id}/sections`, undefined, w.student.token)).json()) as any;
    expect(j.sections.map((s: any) => s.title)).toEqual(["Stage: common+CBSE"]);
    // owner sees every section in both endpoints
    j = (await (await req("GET", `/courses/${c.id}`, undefined, w.teacher.token)).json()) as any;
    expect(j.course.sections).toHaveLength(2);
    j = (await (await req("GET", `/courses/${c.id}/sections`, undefined, w.teacher.token)).json()) as any;
    expect(j.sections).toHaveLength(2);
    // helper level: same rule
    expect(programSections(c.sections, c.lessons, "CBSE").map((s) => s.title)).toEqual(["Stage: common+CBSE"]);
    expect(programSections(c.sections, c.lessons, null)).toHaveLength(2);
  });

  it("catalog: ?board= filters by course-declared board; bad value → 400", async () => {
    const w = await mkWorld();
    mkCourse(w.teacher.userId, { subject: "maths", board: "CBSE" });
    const j = (await (await req("GET", "/courses?board=CBSE", undefined, w.teacher.token)).json()) as any;
    expect(j.courses.length).toBeGreaterThan(0);
    expect(j.courses.every((c: any) => c.curriculumTags?.board === "CBSE")).toBe(true);
    expect((await req("GET", "/courses?board=NOPE", undefined, w.teacher.token)).status).toBe(400);
  });

  it("courseFitsProgram + publish gate: board without subject+grade → PROGRAM_INCOMPLETE", async () => {
    expect(courseFitsProgram({ curriculumTags: { board: "CBSE" } }, "CBSE")).toBe(true);
    expect(courseFitsProgram({ curriculumTags: { board: "ICSE" } }, "CBSE")).toBe(false);
    expect(courseFitsProgram({ curriculumTags: {} }, "CBSE")).toBe(true);
    const w = await mkWorld();
    // assembly PUT /tags validates + stores; publishCheck blocks a hollow board
    const bk = uploadBook(books, w.teacher.userId, { title: "B", format: "txt", rights: "mine" });
    units.putUnit({ id: `u${seq}`, bookId: bk.id, ownerUserId: w.teacher.userId, title: "T", summary: "s", objective: "o", prerequisites: [], related: [], level: 1, estMinutes: 5, mistakes: [], examples: [], sources: [], provenance: "author", status: "approved", createdAt: Date.now() } as any);
    const aid = `a${seq}`;
    const a = { id: aid, bookId: bk.id, ownerUserId: w.teacher.userId, title: "C", modules: [], lessons: [{ id: "l1", moduleId: "", ordinal: 1, title: "L", durationSec: 60, unitIds: [`u${seq}`], script: [] }], tocSimilarity: 0, status: "draft", createdAt: Date.now() } as any;
    assemblies.putAssembly(a);
    expect((await req("PUT", `/assemblies/${aid}/tags`, { tags: { board: "CBSE" } }, w.teacher.token)).status).toBe(400); // PROGRAM_INCOMPLETE
    expect((await req("PUT", `/assemblies/${aid}/tags`, { tags: { board: "cbse" } }, w.teacher.token)).status).toBe(400); // BAD_BOARD
    expect((await req("PUT", `/assemblies/${aid}/tags`, { tags: { board: "CBSE", subject: "maths", grade: "7" } }, w.teacher.token)).status).toBe(200);
    expect(publishCheck(books, units, assemblies.assemblyById(aid)!).ok).toBe(true);
    const a2 = { ...a, id: `${aid}b`, curriculumTags: { board: "ICSE" } } as any;
    assemblies.putAssembly(a2);
    expect(publishCheck(books, units, a2).issues.some((i) => i.startsWith("PROGRAM_TAGS"))).toBe(true);
  });
});
