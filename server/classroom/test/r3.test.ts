import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { register } from "../src/auth";
import { verifyCertificate } from "../src/cert";

let srv: Server, port: number;
const users = memStore(), courses = memCourseStore(), progress = memProgressStore();
let strangerTok = "", learnerTok = "", learnerId = "", courseId = "", lessonId = "";

const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const login = async (email: string) =>
  (await (await req("POST", "/auth/login", { region: "us", email, password: "pw123456" })).json() as { token: string }).token;

beforeAll(async () => {
  const owner = register(users, { region: "us", email: "own@d.c", displayName: "Teach", password: "pw123456", birthYear: 1990 });
  const stranger = register(users, { region: "us", email: "str@d.c", displayName: "S", password: "pw123456", birthYear: 1986 });
  const learner = register(users, { region: "us", email: "kid@d.c", displayName: "L", password: "pw123456", birthYear: 2001 });
  learnerId = learner.id;
  const c = createCourse(courses, owner.id, { title: "Cert 101", region: "us" });
  publishCourse(courses, c, [
    { title: "L1", durationSec: 60, packageUri: "p1" },
    { title: "L2", durationSec: 60, packageUri: "p2" },
  ]);
  courseId = c.id; lessonId = c.lessons[0]!.id;
  enroll(courses, learnerId, c.id, "us");
  void stranger;
  srv = makeApi(users, courses, progress).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  strangerTok = await login("str@d.c"); learnerTok = await login("kid@d.c");
});
afterAll(() => srv?.close());

describe("R-3: learner report (self only) + signed certificate", () => {
  it("🔴 another user gets 403; the learner reads their own report", async () => {
    expect((await req("GET", `/learners/${learnerId}/report`, undefined, strangerTok)).status).toBe(403);
    const r = await req("GET", `/learners/${learnerId}/report`, undefined, learnerTok);
    expect(r.status).toBe(200);
    const rep = (await r.json()) as { learner: { id: string }; courses: { lessonsTotal: number }[] };
    expect(rep.learner.id).toBe(learnerId);
    expect(rep.courses[0]!.lessonsTotal).toBe(2);
  });

  it("🔴 certificate refused while incomplete; issued when all lessons watched", async () => {
    expect((await req("POST", `/courses/${courseId}/certificate`, {}, learnerTok)).status).toBe(409);
    // not enrolled users can't claim a cert at all
    expect((await req("POST", `/courses/${courseId}/certificate`, {}, strangerTok)).status).toBe(403);
    for (const l of ["L1", "L2"] as const) void l;
    await req("POST", "/progress", { courseId, lessonId, state: "watched", positionSec: 42 }, learnerTok);
    const l2 = courses.courseById(courseId)!.lessons[1]!.id;
    await req("POST", "/progress", { courseId, lessonId: l2, state: "passed", positionSec: 60, quizScore: 1 }, learnerTok);
    // V-6/SEC: a client-claimed quizScore is ignored — only the server-scored quiz sets it
    expect(progress.get(learnerId, l2)!.quizScore).toBeNull();
    progress.get(learnerId, l2)!.quizScore = 1; // as the /quiz route would after a real pass
    const r = await req("POST", `/courses/${courseId}/certificate`, {}, learnerTok);
    expect(r.status).toBe(201);
    const { certificate } = (await r.json()) as { certificate: { id: string; signature: string; keyId: string } };
    expect(certificate.signature).toMatch(/^[0-9a-f]{128}$/);

    // public verify page: cert + key + verdict
    const v = await req("GET", `/certificates/${certificate.id}/verify`);
    const body = (await v.json()) as { valid: boolean; publicKey: string; certificate: { signature: string } };
    expect(v.status).toBe(200);
    expect(body.valid).toBe(true);
    // tampered signature fails verification
    const forged = { ...body.certificate, displayName: "Forged" } as never;
    expect(verifyCertificate(forged, body.publicKey)).toBe(false);
    // unknown cert → 404
    expect((await req("GET", `/certificates/nope/verify`)).status).toBe(404);
    // report now shows the completed lessons + quiz
    const rep2 = (await (await req("GET", `/learners/${learnerId}/report`, undefined, learnerTok)).json()) as {
      courses: { lessonsDone: number; quizzesPassed: number; timeSec: number }[];
    };
    expect(rep2.courses[0]!.lessonsDone).toBe(2);
    expect(rep2.courses[0]!.quizzesPassed).toBe(1);
    expect(rep2.courses[0]!.timeSec).toBe(102);
  });
});

describe("R-4: presenter presets", () => {
  it("public preset list; owner picks, others/unknown rejected", async () => {
    const list = await req("GET", "/presenter-presets");
    expect(list.status).toBe(200);
    const { presets } = (await list.json()) as { presets: { id: string }[] };
    expect(presets.map((p) => p.id)).toContain("mena-conservative");
    // owner picks a preset
    const ownerTok = await login("own@d.c");
    const ok = await req("PUT", `/courses/${courseId}/presenter`, { presetId: "school-formal" }, ownerTok);
    expect(ok.status).toBe(200);
    expect(courses.courseById(courseId)!.presenterPreset).toBe("school-formal");
    // 🔴 non-owner → 403; unknown preset → 400
    expect((await req("PUT", `/courses/${courseId}/presenter`, { presetId: "neutral" }, strangerTok)).status).toBe(403);
    expect((await req("PUT", `/courses/${courseId}/presenter`, { presetId: "nope" }, ownerTok)).status).toBe(400);
  });
});
