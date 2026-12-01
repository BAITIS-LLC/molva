import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { register } from "../src/auth";
import { validateMoments } from "../src/player";

let srv: Server;
let port = 0;
const stores = makeStores();
let teacherToken = "";
let teacherId = "";

const req = (method: string, path: string, body?: unknown, token?: string) =>
  fetch(`http://localhost:${port}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

beforeAll(async () => {
  const teacher = register(stores.store, {
    region: "eu",
    email: "importer@saitory.test",
    displayName: "Курс-Архитектор",
    password: "password123",
    birthYear: 1990,
    roles: ["teacher"],
  });
  teacherId = teacher.id;
  // Self-registration stores teacher_pending. Publishing needs a real teacher role.
  stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
  srv = apiFor(stores, {}, serverIdentity()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  const loginRes = await (
    await req("POST", "/auth/login", {
      region: "eu",
      email: "importer@saitory.test",
      password: "password123",
    })
  ).json();
  teacherToken = (loginRes as { token: string }).token;
});

afterAll(() => {
  srv?.close();
});

describe("Universal Course Importer, Curriculum Adapter & Full-Course RPG Gamifier", () => {
  it("GET /course-importer/presets returns 4 external course packs and seeded import history", async () => {
    expect((await req("GET", "/course-importer/presets")).status).toBe(401);
    const res = await req("GET", "/course-importer/presets", undefined, teacherToken);
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.presets).toHaveLength(4);
    expect(data.presets.map((p: any) => p.id)).toEqual([
      "stepik-python-algorithms",
      "scorm-physics-electricity",
      "fgos-algebra-functions",
      "moodle-biochem-genetics",
    ]);
    expect(data.importHistory.length).toBeGreaterThanOrEqual(3);
  });

  it("POST /course-importer/preview adapts and gamifies presets and custom JSON/XML/Markdown syllabi", async () => {
    const res = await req("POST", "/course-importer/preview", {
      presetId: "scorm-physics-electricity",
      adaptationConfig: {
        targetGradeBand: "grades_7_9",
        curriculumStandard: "fgos_ru",
        gamificationProfile: "story_rpg_full",
        vrmPresenterStyle: "professor_arya_vrm",
        lessonDurationMin: 15,
        mechanicsMix: { quiz: true, matching: true, order: true, cloze: true, explorable: true },
        generateBossRaid: true,
        generateFsrsDeck: true,
        generateGateTasks: true,
      },
    }, teacherToken);
    expect(res.status).toBe(200);
    const { preview } = (await res.json()) as any;
    expect(preview.lessons).toHaveLength(4);
    for (const l of preview.lessons) {
      expect(l.before.rawTitle.length).toBeGreaterThan(3);
      expect(l.after.summary).toContain("Адаптированный конспект");
      expect(l.after.gateTask).toContain("Задание-ворота");
      expect(l.after.criteria).toHaveLength(3);
      expect(l.after.moments).toHaveLength(4);
      expect(() => validateMoments(l.after.moments, l.after.durationSec)).not.toThrow();
    }
    expect(preview.bossRaid.enabled).toBe(true);
    expect(preview.bossRaid.questions).toHaveLength(4);
    expect(preview.fsrsDeck.cards.length).toBeGreaterThanOrEqual(12);
    expect(preview.telemetry.estimatedEngagementBoost).toBe("+68%");

    // Also test custom Markdown syllabus parsing
    const mdRes = await req("POST", "/course-importer/preview", {
      sourceFormat: "markdown_syllabus",
      rawContent: "# Курс: Олимпиадная Химия\n## Модуль 1: Строение атома\nОрбитали и квантовые числа.\n## Модуль 2: Химическая связь\nГибридизация и полярность связей.",
      adaptationConfig: { targetGradeBand: "olympiad_pro", curriculumStandard: "olympiad_top100" },
    }, teacherToken);
    expect(mdRes.status).toBe(200);
    const mdData = (await mdRes.json()) as any;
    expect(mdData.preview.lessons).toHaveLength(2);
    expect(mdData.preview.adaptedCourseTitle).toContain("Олимпиадная Химия");
  });

  it("POST /course-importer/commit creates a real playable course, lessons, moments, VRM track, FSRS cards, and Boss Raid", async () => {
    const commitRes = await req(
      "POST",
      "/course-importer/commit",
      {
        presetId: "stepik-python-algorithms",
        customCourseTitle: "Python и Алгоритмы: Импортированный RPG-Курс",
        adaptationConfig: {
          targetGradeBand: "grades_7_9",
          curriculumStandard: "fgos_ru",
          gamificationProfile: "story_rpg_full",
          vrmPresenterStyle: "cyber_mentor_vrm",
          lessonDurationMin: 15,
          mechanicsMix: { quiz: true, matching: true, order: true, cloze: true, explorable: true },
          generateBossRaid: true,
          generateFsrsDeck: true,
          generateGateTasks: true,
        },
      },
      teacherToken,
    );
    expect(commitRes.status).toBe(201);
    const committed = (await commitRes.json()) as any;
    expect(committed.ok).toBe(true);
    expect(committed.courseId).toBeTruthy();
    expect(committed.lessonIds).toHaveLength(4);
    expect(committed.raidId).toBeTruthy();
    expect(stores.schools.schoolStudentByUserId(teacherId)).toBeUndefined();

    // 1. Verify course exists in GET /courses/:id with sections, glossary, and lesson metadata
    const courseRes = await req("GET", `/courses/${committed.courseId}`);
    expect(courseRes.status).toBe(200);
    const { course } = (await courseRes.json()) as any;
    expect(course.title).toBe("Python и Алгоритмы: Импортированный RPG-Курс");
    expect(course.status).toBe("published");
    expect(course.lessons).toHaveLength(4);
    expect(course.sections).toHaveLength(4);
    expect(course.glossary.length).toBeGreaterThan(0);

    // 2. Verify Lesson 1 is immediately playable in Player (GET /courses/:cid/lessons/:lid/play) with moments + 3D VRM avatar
    const playRes = await req(
      "GET",
      `/courses/${committed.courseId}/lessons/${committed.firstLessonId}/play`,
      undefined,
      teacherToken,
    );
    expect(playRes.status).toBe(200);
    const playData = (await playRes.json()) as any;
    expect(playData.moments).toHaveLength(4);
    expect(playData.manifest.vrmAvatar).toBeTruthy();
    expect(playData.manifest.vrmSummary).toBeTruthy();

    // The raid is stored, but the importer is not rostered as a student, so the
    // learner raid screen stays closed (that roster row used to break teacher DMs).
    const raid = stores.dungeons.raids.raidById(committed.raidId);
    expect(raid?.id).toBe(committed.raidId);
    expect(raid?.questions.length).toBeGreaterThan(0);
    expect((await req("GET", `/me/raids/${committed.raidId}`, undefined, teacherToken)).status).toBe(403);
  });
});
