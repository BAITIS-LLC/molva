import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memProgramStore } from "../src/programs";
import { memGateStore } from "../src/gates";
import { memArtifactStore } from "../src/artifacts";
import { memInterestStore } from "../src/interests";
import { memExamStore } from "../src/exam";
import { seedPilot } from "../src/seed-pilot";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(),
  programs = memProgramStore(), gates = memGateStore(), artifacts = memArtifactStore(),
  interests = memInterestStore(), exams = memExamStore();
let srv: Server, port: number;
let seed: ReturnType<typeof seedPilot>;
beforeAll(async () => {
  seed = seedPilot({ store: users, courses, programs, gates, exams, interests, students: 5 });
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never, programs, gates, artifacts, interests, exams).listen(0);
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
const get = (p: string, token?: string) =>
  fetch(`http://localhost:${port}${p}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
const loginTok = async (email: string, region = "us") =>
  (await (await post("/auth/login", { region, email, password: "synthetic" })).json()).token as string;

describe("P-6 pilot seed + e2e", () => {
  it("level-1 course: 4 stages / 53 lessons / check gates / 3 exams / synthetic students", async () => {
    const c = courses.courseById(seed.courseId)!;
    expect(c.lessons).toHaveLength(53);
    expect(c.sections).toHaveLength(18);
    expect(gates.gatesOf(c.id)).toHaveLength(19); // 18 checks (1+6+7+4) + final submission
    expect(exams.examsOf(c.id)).toHaveLength(3);
    expect(interests.questions()).toHaveLength(3);
    const prog = programs.programById(seed.programId)!;
    expect(prog.routes).toHaveLength(4); // base + 3 specializations
    expect(prog.levels[0]!.courseId).toBe(c.id);
    expect(courses.enrollmentOf(seed.studentIds[0]!, c.id)).toBeTruthy();
  });

  it("e2e: student finishes stage 0 → check rejected without video → accepted → stage 1 opens", async () => {
    const sTok = await loginTok("pilot-student-1@saitory.dev");
    const tTok = await loginTok("pilot-teacher@saitory.dev");
    const c = courses.courseById(seed.courseId)!;
    const [stage0, stage1a] = c.sections;
    const l1 = c.lessons.find((l) => l.sectionId === stage1a!.id)!;

    // stage-1 lesson locked before any check
    expect((await get(`/courses/${c.id}/lessons/${l1.id}/play`, sTok)).status).toBe(403);
    // finish stage-0 lessons
    for (const l of c.lessons.filter((x) => x.sectionId === stage0!.id))
      await post("/progress", { courseId: c.id, lessonId: l.id, state: "passed", positionSec: 300 }, sTok);

    const gate0 = gates.gatesOf(c.id).find((g) => g.afterSectionId === stage0!.id)!;
    // auto-check: check 0 requires a video
    const r0 = await post(`/gates/${gate0.id}/submissions`, {}, sTok);
    expect(r0.status).toBe(400);
    expect((await r0.json()).missing).toEqual(["video"]);
    // upload + submit properly
    const v = (await (await post("/artifacts", { kind: "video", uri: "https://cdn.example/run.mp4", sizeBytes: 1e6 }, sTok)).json()).artifact;
    const sub = (await (await post(`/gates/${gate0.id}/submissions`, { artifacts: { video: v.id } }, sTok)).json()).submission;
    expect(sub.status).toBe("pending");
    // still locked until the teacher accepts
    expect((await get(`/courses/${c.id}/lessons/${l1.id}/play`, sTok)).status).toBe(403);
    // teacher reviews → accepted → gate opens
    await post(`/gate-submissions/${sub.id}/review`, { accept: true }, tTok);
    expect((await get(`/courses/${c.id}/lessons/${l1.id}/play`, sTok)).status).toBe(200);
  });
});
