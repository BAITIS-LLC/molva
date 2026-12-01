import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSpaceStore, scriptDoctor, mentorHints } from "../src/spaces";

let srv: Server, port: number;
const users = memStore(), courses = memCourseStore();
const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const reg = async (email: string) => {
  await req("POST", "/auth/register", { region: "us", email, displayName: "T", password: "pw123456", birthYear: 1990 });
  return ((await (await req("POST", "/auth/login", { region: "us", email, password: "pw123456" })).json()) as { token: string; user: { id: string } });
};

let teacher: { token: string; user: { id: string } }, student: { token: string }, stranger: { token: string }, courseId = "", spaceId = "";
beforeAll(async () => {
  srv = makeApi(users, courses, memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  teacher = await reg("t@s.c"); student = await reg("s@s.c"); stranger = await reg("x@s.c");
  const c = createCourse(courses, teacher.user.id, { title: "Course", region: "us" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "mem://x" }]);
  courseId = c.id;
});
afterAll(() => srv?.close());

describe("SP-1: text space", () => {
  it("owner creates; member reads; 🔴 stranger/non-owner rejected", async () => {
    expect((await req("POST", `/courses/${courseId}/spaces`, { kind: "text", title: "Draft" }, student.token)).status).toBe(403); // not owner
    expect((await req("POST", `/courses/${courseId}/spaces`, { kind: "bogus" }, teacher.token)).status).toBe(400);
    const s = (await (await req("POST", `/courses/${courseId}/spaces`, { kind: "text", title: "Draft" }, teacher.token)).json()) as { space: { id: string } };
    spaceId = s.space.id;
    expect((await req("GET", `/courses/${courseId}/spaces`, undefined, stranger.token)).status).toBe(403); // not enrolled
    await req("POST", `/courses/${courseId}/enroll`, {}, student.token);
    const list = (await (await req("GET", `/courses/${courseId}/spaces`, undefined, student.token)).json()) as { spaces: { id: string }[] };
    expect(list.spaces.map((x) => x.id)).toContain(spaceId);
  });

  it("session is private per student — state saves per owner only", async () => {
    const sess = (await (await req("GET", `/spaces/${spaceId}/session`, undefined, student.token)).json()) as { session: { id: string; userId: string } };
    const saved = await req("PUT", `/spaces/${spaceId}/session`, { state: { text: "my draft" } }, student.token);
    expect((await saved.json() as { session: { state: { text: string } } }).session.state.text).toBe("my draft");
    // stranger cannot even open a session on the space (not enrolled)
    expect((await req("GET", `/spaces/${spaceId}/session`, undefined, stranger.token)).status).toBe(403);
  });

  it("script-doctor + mentor return findings/hints; 🔴 wrong-kind space 400s", async () => {
    const doc = ".LESSON Demo\n\n.BEAT Hook\nSAYS Hello class.\n";
    const d = (await (await req("POST", `/spaces/${spaceId}/doctor`, { text: doc }, teacher.token)).json()) as { findings: unknown[] };
    expect(Array.isArray(d.findings)).toBe(true);
    const m = (await (await req("POST", `/spaces/${spaceId}/mentor`, { text: doc }, teacher.token)).json()) as { hints: { code: string }[] };
    expect(m.hints.some((h) => h.code === "NO_OBJECTIVE" || h.code === "THIN_LESSON")).toBe(true);
    const cs = (await (await req("POST", `/courses/${courseId}/spaces`, { kind: "code" }, teacher.token)).json()) as { space: { id: string } };
    expect((await req("POST", `/spaces/${cs.space.id}/doctor`, { text: doc }, teacher.token)).status).toBe(400);
    // unit-level sanity
    expect(scriptDoctor("")).toEqual(expect.any(Array));
    expect(mentorHints("").some((h) => h.code === "NO_BEATS")).toBe(true);
  });
});
