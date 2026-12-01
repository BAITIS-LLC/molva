import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, publishCourse, createCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memProgramStore } from "../src/programs";
import { memInterestStore } from "../src/interests";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(),
  programs = memProgramStore(), interests = memInterestStore();
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never, programs, undefined as never, undefined as never, interests).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  interests.putQuestions([
    { id: "q-build", tag: "level-design", prompt: "I like building spaces" },
    { id: "q-logic", tag: "programming", prompt: "I like logic and blueprints" },
    { id: "q-art", tag: "vfx", prompt: "I like visuals and effects" },
  ]);
});
afterAll(() => srv.close());

const post = (p: string, b: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(b),
  });
const get = (p: string, token?: string) =>
  fetch(`http://localhost:${port}${p}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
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
const mkCourse = (ownerId: string, title: string) => {
  const c = createCourse(courses, ownerId, { title, region: "us" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "mem://pkg" }]);
  return c;
};

describe("P-5 interest questionnaire", () => {
  it("answers → tag profile → ranked next-level recommendations", async () => {
    const t = await mkTeacher("p5t1@b.c"), s = await mkStudent("p5s1@b.c");
    const prog = (await (await post("/programs", { title: "UE Pilot" }, t.token)).json()).program;
    const base = mkCourse(t.id, "Base"), ld = mkCourse(t.id, "Level Design"), prog2 = mkCourse(t.id, "Blueprints"), art = mkCourse(t.id, "VFX");
    const level = (c: { id: string }, position: number, skillTag: string, prerequisites: string[] = []) =>
      post(`/programs/${prog.id}/levels`, { courseId: c.id, position, skillTag, prerequisites }, t.token).then((r) => r.json());
    await level(base, 1, "core");
    await level(ld, 2, "level-design", [base.id]);
    await level(prog2, 3, "programming", [base.id]);
    await level(art, 4, "vfx", [base.id]);

    // questions list is public to auth'd users
    const qs = (await (await get(`/programs/${prog.id}/interest-questions`, s.token)).json()).questions;
    expect(qs).toHaveLength(3);

    // student likes level-design a lot, programming a bit
    const r = await post(`/programs/${prog.id}/interest-answers`, {
      answers: [
        { questionId: "q-build", score: 5 },
        { questionId: "q-logic", score: 2 },
        { questionId: "q-art", score: 1 },
      ],
    }, s.token);
    const { profile, recommendations } = await r.json();
    expect(profile.tags).toEqual({ "level-design": 5, programming: 2, vfx: 1 });
    expect(recommendations[0].courseId).toBe(ld.id);
    expect(recommendations[0].matchedTags).toEqual(["level-design"]);
    expect(recommendations.map((x: { courseId: string }) => x.courseId)).toContain(prog2.id);

    // persisted profile → GET recommendations returns the same ranking
    const rec2 = (await (await get(`/programs/${prog.id}/recommendations`, s.token)).json()).recommendations;
    expect(rec2[0].courseId).toBe(ld.id);
  });

  it("🔴 unauthenticated can't answer/read; unknown program → 404; completed levels excluded", async () => {
    const t = await mkTeacher("p5t2@b.c"), s = await mkStudent("p5s2@b.c");
    const prog = (await (await post("/programs", { title: "P2" }, t.token)).json()).program;
    const c1 = mkCourse(t.id, "Done"), c2 = mkCourse(t.id, "Next");
    await post(`/programs/${prog.id}/levels`, { courseId: c1.id, position: 1, skillTag: "level-design" }, t.token);
    await post(`/programs/${prog.id}/levels`, { courseId: c2.id, position: 2, skillTag: "level-design" }, t.token);

    expect((await get(`/programs/${prog.id}/interest-questions`)).status).toBe(401);
    expect((await post(`/programs/${prog.id}/interest-answers`, { answers: [] })).status).toBe(401);
    expect((await post(`/programs/${crypto.randomUUID()}/interest-answers`, { answers: [] }, s.token)).status).toBe(404);
    // unknown question ids are ignored, not fatal
    const rr = await post(`/programs/${prog.id}/interest-answers`, {
      answers: [{ questionId: "nope", score: 5 }, { questionId: "q-build", score: 4 }],
    }, s.token);
    expect(rr.status).toBe(200);

    // mark c1 completed → excluded from recommendations
    progress.addBadge({ id: "b1", userId: s.id, kind: "course_complete", courseId: c1.id, earnedAt: Date.now() });
    const rec = (await (await get(`/programs/${prog.id}/recommendations`, s.token)).json()).recommendations;
    expect(rec.map((x: { courseId: string }) => x.courseId)).toEqual([c2.id]);
  });
});
