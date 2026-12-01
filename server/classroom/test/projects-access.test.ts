import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore } from "../src/teacher";
import { memProjectStore, createProject } from "../src/projects";
import { register } from "../src/auth";

let srv: Server, port: number;
const users = memStore(), courses = memCourseStore(), projects = memProjectStore();
let projectId = "", submissionId = "";
let ownerTok = "", enrolledTok = "", outsiderTok = "", foreignTeacherTok = "", peerTok = "";

const post = (p: string, b: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(b),
  });
const login = async (email: string) =>
  (await (await post("/auth/login", { region: "us", email, password: "pw123456" })).json()).token as string;

beforeAll(async () => {
  const reg = (email: string, roles?: "teacher"[]) => register(users, { region: "us", email, displayName: email, password: "pw123456", birthYear: 1990, ...(roles ? { roles } : {}) });
  const owner = reg("own@t.c"), enrolled = reg("enr@t.c"), outsider = reg("out@t.c"),
    peer = reg("peer@t.c"), foreign = reg("ft@t.c", ["teacher"]); // teacher, but not of THIS course
  const c = createCourse(courses, owner.id, { title: "C", region: "us" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "p" }]);
  enroll(courses, enrolled.id, c.id, "us");
  enroll(courses, peer.id, c.id, "us");
  const p = createProject(projects, owner.id, c.id, { title: "P", brief: "b", rubric: [{ id: "r", label: "r", max: 10 }] });
  projectId = p.id;
  srv = makeApi(users, courses, memProgressStore(), memPackageStore(), {}, undefined, projects).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  ownerTok = await login("own@t.c"); enrolledTok = await login("enr@t.c");
  outsiderTok = await login("out@t.c"); foreignTeacherTok = await login("ft@t.c"); peerTok = await login("peer@t.c");
});
afterAll(() => srv.close());

describe("🔴 C-7 access rules", () => {
  it("non-enrolled user cannot submit; enrolled can", async () => {
    const r = await post(`/projects/${projectId}/submissions`, { artifactUri: "file://x" }, outsiderTok);
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("NOT_ENROLLED");
    const ok = await post(`/projects/${projectId}/submissions`, { artifactUri: "file://x" }, enrolledTok);
    expect(ok.status).toBe(201);
    submissionId = (await ok.json()).submission.id;
  });

  it("author cannot self-review; owner reviews as teacher; enrolled peer reviews as peer", async () => {
    const self = await post(`/submissions/${submissionId}/review`, { scores: { r: 10 } }, enrolledTok);
    expect(self.status).toBe(403);
    expect((await self.json()).error).toBe("OWN_SUBMISSION");
    const t = await post(`/submissions/${submissionId}/review`, { scores: { r: 9 } }, ownerTok);
    expect(t.status).toBe(201);
    expect((await t.json()).review.kind).toBe("teacher");
    const p = await post(`/submissions/${submissionId}/review`, { scores: { r: 5 } }, peerTok);
    expect(p.status).toBe(201);
    expect((await p.json()).review.kind).toBe("peer");
  });

  it("teacher of a DIFFERENT course is treated as peer → rejected when not enrolled", async () => {
    const r = await post(`/submissions/${submissionId}/review`, { scores: { r: 5 } }, foreignTeacherTok);
    expect(r.status).toBe(403); // foreign teacher isn't enrolled here → not a teacher for this course, not a peer
    const rej = await post(`/submissions/${submissionId}/review`, { scores: { r: 5 } }, outsiderTok);
    expect(rej.status).toBe(403);
    expect((await rej.json()).error).toBe("NOT_ENROLLED");
  });
});
