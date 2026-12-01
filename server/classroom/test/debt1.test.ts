import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memGamifyStore } from "../src/gamify";
import { memProjectStore, createProject } from "../src/projects";
import { register } from "../src/auth";

let srv: Server, port: number;
const users = memStore(), courses = memCourseStore(), gamify = memGamifyStore(), projects = memProjectStore();
let enrolledTok = "", outsiderTok = "", draftCourseId = "";

const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const login = async (email: string) =>
  (await (await req("POST", "/auth/login", { region: "us", email, password: "pw123456" })).json() as { token: string }).token;

beforeAll(async () => {
  const owner = register(users, { region: "us", email: "own@d.c", displayName: "O", password: "pw123456", birthYear: 1990 });
  const enrolled = register(users, { region: "us", email: "enr@d.c", displayName: "E", password: "pw123456", birthYear: 1990 });
  const outsider = register(users, { region: "us", email: "out@d.c", displayName: "S", password: "pw123456", birthYear: 1990 });
  // published course + project; draft course + project
  const pub = createCourse(courses, owner.id, { title: "Pub", region: "us" });
  publishCourse(courses, pub, [{ title: "L", durationSec: 60, packageUri: "p" }]);
  enroll(courses, enrolled.id, pub.id, "us");
  createProject(projects, owner.id, pub.id, { title: "PP", brief: "b", rubric: [{ id: "r", label: "r", max: 10 }] });
  const draft = createCourse(courses, owner.id, { title: "Draft", region: "us" });
  draftCourseId = draft.id;
  createProject(projects, owner.id, draft.id, { title: "DP", brief: "secret brief", rubric: [{ id: "r", label: "r", max: 10 }] });
  srv = makeApi(users, courses, memProgressStore(), undefined as never, {}, gamify, projects).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  enrolledTok = await login("enr@d.c"); outsiderTok = await login("out@d.c");
});
afterAll(() => srv?.close());

describe("DEBT: rate limit + access gaps", () => {
  it("🔴 credential endpoints 429 after the per-minute cap", async () => {
    process.env.RATE_LIMIT_PER_MIN = "2";
    try {
      // fresh path bucket (/auth/oidc): 2 pass through (501 stub), 3rd limited
      expect((await req("POST", "/auth/oidc", {})).status).toBe(501);
      expect((await req("POST", "/auth/oidc", {})).status).toBe(501);
      const r = await req("POST", "/auth/oidc", {});
      expect(r.status).toBe(429);
      expect((await r.json() as { error: string }).error).toBe("RATE_LIMITED");
      // a second fresh path bucket is limited too
      expect((await req("POST", "/auth/oidc/start", {})).status).toBe(501); // counts
      expect((await req("POST", "/auth/oidc/start", {})).status).toBe(501); // counts
      expect((await req("POST", "/auth/oidc/start", {})).status).toBe(429);
    } finally { delete process.env.RATE_LIMIT_PER_MIN; }
  });

  it("🔴 review card without enrollment → NOT_ENROLLED; enrolled → 201", async () => {
    const bad = await req("POST", "/review/cards", { courseId: "x", lessonId: "l" }, outsiderTok);
    expect(bad.status).toBe(403);
    expect((await bad.json() as { error: string }).error).toBe("NOT_ENROLLED");
    const pub = courses.catalog({ region: "us" })[0]!;
    const ok = await req("POST", "/review/cards", { courseId: pub.id, lessonId: "l" }, enrolledTok);
    expect(ok.status).toBe(201);
  });

  it("🔴 draft course projects hidden from strangers; owner + published readable", async () => {
    const noTok = await req("GET", `/courses/${draftCourseId}/projects`);
    expect(noTok.status).toBe(404); // not published, not owner → invisible
    const stranger = await req("GET", `/courses/${draftCourseId}/projects`, undefined, outsiderTok);
    expect(stranger.status).toBe(404);
    const owner = await req("GET", `/courses/${draftCourseId}/projects`, undefined, await login("own@d.c"));
    expect(owner.status).toBe(200);
    expect(((await owner.json()) as { projects: unknown[] }).projects.length).toBe(1);
    const pub = courses.catalog({ region: "us" })[0]!;
    const visible = await req("GET", `/courses/${pub.id}/projects`, undefined, outsiderTok);
    expect(visible.status).toBe(200);
  });
});
