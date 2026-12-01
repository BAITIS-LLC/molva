import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse, enroll } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memProjectStore, createProject, submit } from "../src/projects";
import { register } from "../src/auth";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(), projects = memProjectStore();
let srv: Server, port: number;
let teacherId: string, otherTeacherId: string, s1Id: string, s2Id: string, strangerId: string, courseId: string;
beforeAll(async () => {
  const mk = (email: string) => register(users, { region: "us", email, displayName: email, password: "pw123456", birthYear: 1990 });
  teacherId = mk("t@x.dev").id; users.putRole({ userId: teacherId, kind: "teacher", scope: {} });
  otherTeacherId = mk("t2@x.dev").id; users.putRole({ userId: otherTeacherId, kind: "teacher", scope: {} });
  s1Id = mk("s1@x.dev").id; s2Id = mk("s2@x.dev").id; strangerId = mk("stranger@x.dev").id;
  const c = publishCourse(courses, createCourse(courses, teacherId, { title: "P", region: "us" }), [{ title: "L", durationSec: 60, packageUri: "mem://x" }]);
  courseId = c.id;
  enroll(courses, s1Id, c.id, "us"); enroll(courses, s2Id, c.id, "us");
  // s1 has a submission on a project in this course → her portfolio is non-empty
  const p = createProject(projects, teacherId, c.id, { title: "Proj", brief: "b", rubric: [{ id: "r", label: "R", max: 10 }] });
  submit(projects, p.id, s1Id, "https://x.dev/a.zip");
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, projects).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const tok = async (email: string) => (await (await req("POST", "/auth/login", { region: "us", email, password: "pw123456" })).json()).token as string;

describe("P-7: class-only portfolio + glossary", () => {
  it("portfolio: self + class (peer/teacher) can read; strangers and other-course teachers cannot", async () => {
    const [self, peer, teacher, stranger, otherT] = await Promise.all(
      ["s1@x.dev", "s2@x.dev", "t@x.dev", "stranger@x.dev", "t2@x.dev"].map(tok));
    const url = `/users/${s1Id}/portfolio`;
    expect((await req("GET", url, undefined, self)).status).toBe(200);
    expect((await (await req("GET", url, undefined, peer)).json()).portfolio).toHaveLength(1); // co-enrolled peer
    expect((await req("GET", url, undefined, teacher)).status).toBe(200); // course teacher
    expect((await req("GET", url, undefined, stranger)).status).toBe(403); // no shared class
    expect((await req("GET", url, undefined, otherT)).status).toBe(403); // teaches another course only
    expect((await req("GET", url)).status).toBe(401); // anonymous
    expect((await req("GET", `/users/${strangerId}/portfolio`, undefined, teacher)).status).toBe(403); // target not in class
  });

  it("glossary: owner writes, enrolled reads; strangers/peers-of-other-course denied", async () => {
    const [t, s1, stranger] = await Promise.all(["t@x.dev", "s1@x.dev", "stranger@x.dev"].map(tok));
    const w = await req("PUT", `/courses/${courseId}/glossary`, {
      terms: [
        { term: "Blueprint", definition: "visual scripting" },
        { term: "blueprint", definition: "dup" },          // deduped (case-insensitive)
        { term: "  ", definition: "dropped" },              // empty term dropped
        { term: "Collision", definition: "hit bounds", aliases: ["hitbox", " "] },
      ],
    }, t);
    expect(w.status).toBe(200);
    const g = (await w.json()).glossary;
    expect(g).toHaveLength(2);
    expect(g[1].aliases).toEqual(["hitbox"]);
    // reads
    expect((await req("GET", `/courses/${courseId}/glossary`, undefined, s1)).status).toBe(200);
    expect((await req("GET", `/courses/${courseId}/glossary`, undefined, stranger)).status).toBe(403);
    // write is owner-only
    expect((await req("PUT", `/courses/${courseId}/glossary`, { terms: [] }, s1)).status).toBe(403);
    expect((await req("PUT", `/courses/${courseId}/glossary`, { terms: [{ term: 1 }] }, t)).status).toBe(400);
    expect((await req("PUT", `/courses/${courseId}/glossary`, { terms: [] })).status).toBe(401);
  });
});
