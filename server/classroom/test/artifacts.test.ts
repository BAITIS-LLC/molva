import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, publishCourse, createCourse, addSection, assignLessonToSection } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memGateStore } from "../src/gates";
import { memArtifactStore } from "../src/artifacts";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(),
  gates = memGateStore(), artifacts = memArtifactStore();
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never, undefined as never, gates, artifacts).listen(0);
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
const upload = (token: string, kind: string, uri: string, sizeBytes = 0) =>
  post("/artifacts", { kind, uri, sizeBytes }, token).then((r) => r.json());

describe("P-4 submission artifacts", () => {
  it("gate requires video+2 images+project — auto-check rejects incomplete bundles", async () => {
    const t = await mkTeacher("p4t1@b.c"), s = await mkStudent("p4s1@b.c");
    const c = createCourse(courses, t.id, { title: "L", region: "us" });
    publishCourse(courses, c, [{ title: "x", durationSec: 1, packageUri: "mem://p" }]);
    const sec = addSection(courses, c, "Stage");
    await post(`/courses/${c.id}/enroll`, {}, s.token);
    const g = (await (await post(`/courses/${c.id}/gates`, {
      afterSectionId: sec.id, title: "Checkpoint",
      requires: { video: true, images: 2, project: true },
    }, t.token)).json()).gate;

    // nothing attached → all three kinds missing
    const r0 = await post(`/gates/${g.id}/submissions`, {}, s.token);
    expect(r0.status).toBe(400);
    expect((await r0.json()).missing.sort()).toEqual(["images", "project", "video"]);

    // upload the right parts
    const v = (await upload(s.token, "video", "https://cdn.example/v.mp4", 1e6)).artifact;
    const i1 = (await upload(s.token, "image", "https://cdn.example/1.png", 1e4)).artifact;
    const i2 = (await upload(s.token, "image", "https://cdn.example/2.png", 1e4)).artifact;
    // project via direct link
    const r1 = await post(`/gates/${g.id}/submissions`, {
      artifacts: { video: v.id, images: [i1.id, i2.id], project: "https://github.com/student/proj", note: "design notes" },
    }, s.token);
    expect(r1.status).toBe(201);
    expect((await r1.json()).submission.artifactIds).toEqual([v.id, i1.id, i2.id]);

    // project via uploaded archive artifact
    const arch = (await upload(s.token, "archive", "https://cdn.example/proj.ueproject.zip", 2e9)).artifact;
    const r2 = await post(`/gates/${g.id}/submissions`, {
      artifacts: { video: v.id, images: [i1.id, i2.id], project: arch.id }, partId: "part-2",
    }, s.token);
    expect(r2.status).toBe(201);
    expect((await r2.json()).submission.artifactIds).toContain(arch.id);
  });

  it("🔴 can't attach someone else's artifacts or wrong kinds; oversize rejected at upload", async () => {
    const t = await mkTeacher("p4t2@b.c"), s = await mkStudent("p4s2@b.c"), other = await mkStudent("p4o2@b.c");
    const c = createCourse(courses, t.id, { title: "L", region: "us" });
    publishCourse(courses, c, [{ title: "x", durationSec: 1, packageUri: "mem://p" }]);
    const sec = addSection(courses, c, "Stage");
    await post(`/courses/${c.id}/enroll`, {}, s.token);
    const g = (await (await post(`/courses/${c.id}/gates`, {
      afterSectionId: sec.id, title: "Cp", requires: { video: true },
    }, t.token)).json()).gate;

    // artifact belongs to `other` → counts as missing
    const foreign = (await upload(other.token, "video", "https://cdn.example/theirs.mp4")).artifact;
    const r = await post(`/gates/${g.id}/submissions`, { artifacts: { video: foreign.id } }, s.token);
    expect(r.status).toBe(400);
    expect((await r.json()).missing).toEqual(["video"]);

    // right owner but wrong kind (image where video required) → missing
    const img = (await upload(s.token, "image", "https://cdn.example/pic.png")).artifact;
    expect((await post(`/gates/${g.id}/submissions`, { artifacts: { video: img.id } }, s.token)).status).toBe(400);

    // oversize archive → rejected at upload (5 GiB cap)
    expect((await upload(s.token, "archive", "https://cdn.example/huge.zip", 6 * 1024 ** 3)).error).toBe("OVERSIZE");
    // unauthenticated upload → 401
    expect((await post("/artifacts", { kind: "video", uri: "https://x" })).status).toBe(401);
    // bad kind → 400
    expect((await post("/artifacts", { kind: "doc", uri: "https://x" }, s.token)).status).toBe(400);
  });
});
