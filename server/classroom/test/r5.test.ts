import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { register } from "../src/auth";

let srv: Server, port: number;
const users = memStore(), courses = memCourseStore();
let ownerId = "", ownerTok = "", strangerTok = "";

const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const login = async (email: string) =>
  (await (await req("POST", "/auth/login", { region: "in", email, password: "pw123456" })).json() as { token: string }).token;

beforeAll(async () => {
  ownerId = register(users, { region: "in", email: "own@d.c", displayName: "T", password: "pw123456", birthYear: 1990 }).id;
  register(users, { region: "in", email: "str@d.c", displayName: "S", password: "pw123456", birthYear: 1990 });
  const cbse = createCourse(courses, ownerId, { title: "CBSE Phys", region: "in", curriculumTags: { board: "CBSE", exam: "JEE" } });
  publishCourse(courses, cbse, [{ title: "Kinematics", durationSec: 60, packageUri: "p", curriculumTags: { exam: "NEET" } }]);
  const ib = createCourse(courses, ownerId, { title: "IB Phys", region: "in", curriculumTags: { board: "IB" } });
  publishCourse(courses, ib, [{ title: "Waves", durationSec: 60, packageUri: "p" }]);
  srv = makeApi(users, courses, memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  ownerTok = await login("own@d.c"); strangerTok = await login("str@d.c");
});
afterAll(() => srv?.close());

describe("R-5: curriculum/exam tags + catalog filters", () => {
  it("filters by repeated course tags and lesson-level tags", async () => {
    const all = ((await (await req("GET", "/courses")).json()) as { courses: { title: string }[] }).courses;
    expect(all.length).toBe(2);
    // course-level: board=CBSE → only CBSE Phys
    const byBoard = ((await (await req("GET", "/courses?tag=board:CBSE")).json()) as { courses: { title: string }[] }).courses;
    expect(byBoard.map((c) => c.title)).toEqual(["CBSE Phys"]);
    // multi-tag AND: board=CBSE & exam=JEE → CBSE; board=CBSE & exam=NEET → none (JEE is the course tag)
    const multi = ((await (await req("GET", "/courses?tag=board:CBSE&tag=exam:JEE")).json()) as { courses: { title: string }[] }).courses;
    expect(multi.length).toBe(1);
    const noMatch = ((await (await req("GET", "/courses?tag=board:CBSE&tag=exam:NEET")).json()) as { courses: { title: string }[] }).courses;
    expect(noMatch.length).toBe(0);
    // lesson-level: NEET lives on the lesson → CBSE Phys matches
    const byLesson = ((await (await req("GET", "/courses?lessonTag=exam:NEET")).json()) as { courses: { title: string }[] }).courses;
    expect(byLesson.map((c) => c.title)).toEqual(["CBSE Phys"]);
  });

  it("🔴 owner edits tags; non-owner 403; bad shape 400", async () => {
    const id = courses.catalog({})[0]!.id;
    const ok = await req("PUT", `/courses/${id}/tags`, { tags: { board: "ICSE" } }, ownerTok);
    expect(ok.status).toBe(200);
    expect(courses.courseById(id)!.curriculumTags).toEqual({ board: "ICSE" });
    expect((await req("PUT", `/courses/${id}/tags`, { tags: { board: "X" } }, strangerTok)).status).toBe(403);
    expect((await req("PUT", `/courses/${id}/tags`, { tags: { "": "bad" } }, ownerTok)).status).toBe(400);
    expect((await req("PUT", `/courses/nope/tags`, { tags: {} }, ownerTok)).status).toBe(404);
  });
});
