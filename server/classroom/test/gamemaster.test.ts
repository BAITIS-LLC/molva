import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { apiFor, makeStores } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { createCourse, publishCourse } from "../src/courses";

const S = makeStores();
const { store, courses, gamify, gameMaster } = S;

let srv: Server, port: number;

beforeAll(async () => {
  srv = apiFor(S, {}, serverIdentity()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});

afterAll(() => {
  srv.close();
});

const req = async (m: string, p: string, b?: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m,
    headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const post = (p: string, b: object, t?: string) => req("POST", p, b, t);
const get = (p: string, t?: string) => req("GET", p, undefined, t);

const PW = "gm-test-pass-123";
const reg = async (email: string, name: string) => {
  await post("/auth/register", { region: "in", email, displayName: name, password: PW, birthYear: 1986 });
  const l = (await (await post("/auth/login", { region: "in", email, password: PW })).json()) as any;
  return { token: l.token as string, userId: l.user.id as string };
};

const userXpTotal = (uid: string) =>
  gamify.xpEvents.filter((e) => e.userId === uid).reduce((s, e) => s + e.xp, 0);

describe("Teacher Game Master Console: Live Event Wheel, Class Arena, 1-Click Gamifier & Bottleneck Heatmap", () => {
  let adminTok = "";
  let teacherTok = "";
  let teacherId = "";
  let studentTok = "";
  let studentId = "";
  let classId = "";
  let courseId = "";
  let lessonId = "";

  beforeAll(async () => {
    const admin = await reg("gm-admin@demo.in", "GM Admin");
    adminTok = admin.token;
    store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });

    const schoolRes = (await (
      await post("/schools", { name: "GM Test School", region: "in", contractFlags: { demo: true } }, adminTok)
    ).json()) as any;
    const schoolId = schoolRes.school.id as string;
    store.putRole({ userId: admin.userId, kind: "school_admin", scope: { schoolId } });

    const teacher = await reg("gm-teacher@demo.in", "Ms. Meera");
    teacherTok = teacher.token;
    teacherId = teacher.userId;
    store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId } });

    const c = createCourse(courses, teacherId, {
      title: "Science 7 — Light & Optics",
      region: "in",
    });
    publishCourse(courses, c, [
      { title: "Reflection and Mirrors", durationSec: 420, packageUri: "pkg://gm/l1" },
      { title: "Refraction through Lenses", durationSec: 360, packageUri: "pkg://gm/l2" },
    ]);
    courseId = c.id;
    lessonId = courses.courseById(courseId)!.lessons[0]!.id;

    const clsRes = (await (
      await post(
        `/schools/${schoolId}/classes`,
        { name: "7A", teacherIds: [teacherId], courseIds: [courseId] },
        adminTok,
      )
    ).json()) as any;
    classId = clsRes.class.id as string;

    const roster = (await (
      await post(
        `/schools/${schoolId}/roster`,
        { students: [{ alias: "Asha", ageBand: 13, classId }] },
        adminTok,
      )
    ).json()) as any;
    const st = roster.students[0];
    studentId = st.userId;
    await post(`/schools/${schoolId}/consents`, { studentId, kind: "base", formReceived: true }, adminTok);
    await post(`/schools/${schoolId}/consents`, { studentId, kind: "ai_usage", formReceived: true }, adminTok);
    await post("/auth/activate", { code: st.code, password: PW });
    const stLogin = (await (
      await post("/auth/login", { region: "in", email: `st-${studentId}@school.local`, password: PW })
    ).json()) as any;
    studentTok = stLogin.token;
  });

  it("spins a random or chosen class live event and exposes it to the teacher and students (/classes/me/live-event)", async () => {
    // Student cannot spin the wheel
    const forbidden = await post(`/classes/${classId}/live-event`, { eventKind: "sage_blessing" }, studentTok);
    expect(forbidden.status).toBe(403);

    // Teacher spins a specific event
    const spinRes = await post(`/classes/${classId}/live-event`, { eventKind: "goblin_blitz" }, teacherTok);
    expect([200, 201]).toContain(spinRes.status);
    const spinJson = (await spinRes.json()) as any;
    expect(spinJson.event).toBeTruthy();
    expect(spinJson.event.eventKind).toBe("goblin_blitz");
    expect(spinJson.event.bonusXp).toBe(40);
    expect(spinJson.presets.length).toBeGreaterThanOrEqual(4);

    // Student fetches via /classes/me/live-event
    const meEvRes = await get("/classes/me/live-event", studentTok);
    expect(meEvRes.status).toBe(200);
    const meEvJson = (await meEvRes.json()) as any;
    expect(meEvJson.event?.eventKind).toBe("goblin_blitz");
    expect(meEvJson.event?.classId).toBe(classId);
  });

  it("runs a synchronous Live Class Arena blitz: start -> student answer (-50 HP, +20 XP) -> advance -> end", async () => {
    const startRes = await post(
      `/classes/${classId}/arena/start`,
      { courseId, bossName: "Mirror Phantom" },
      teacherTok,
    );
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as any;
    expect(startJson.arena).toBeTruthy();
    expect(startJson.arena.bossName).toBe("Mirror Phantom");
    expect(startJson.arena.bossHp).toBe(500);
    expect(startJson.arena.bossMaxHp).toBe(500);
    expect(startJson.arena.roundIndex).toBe(0);
    expect(startJson.arena.currentQuestion).toBeTruthy();

    // Student fetches current arena via /classes/me/arena
    const stArenaRes = await get("/classes/me/arena", studentTok);
    expect(stArenaRes.status).toBe(200);
    const stArenaJson = (await stArenaRes.json()) as any;
    expect(stArenaJson.arena.id).toBe(startJson.arena.id);
    expect(stArenaJson.arena.myAnsweredCurrentRound).toBe(false);

    // Find correct answer from store session to verify hit mechanics
    const rawSession = gameMaster.activeArenaForClass(classId)!;
    const q0 = rawSession.questions[0]!;

    const xpBefore = userXpTotal(studentId);
    const ansRes = await post(
      `/classes/${classId}/arena/answer`,
      { roundIndex: 0, answerIndex: q0.correctIndex },
      studentTok,
    );
    expect(ansRes.status).toBe(200);
    const ansJson = (await ansRes.json()) as any;
    expect(ansJson.correct).toBe(true);
    expect(ansJson.damageDealt).toBe(50);
    expect(ansJson.xpAwarded).toBe(20);
    expect(ansJson.arena.bossHp).toBe(450);
    expect(ansJson.arena.myAnsweredCurrentRound).toBe(true);
    expect(userXpTotal(studentId)).toBe(xpBefore + 20);

    // Duplicate answer in the same round is rejected
    const dupRes = await post(
      `/classes/${classId}/arena/answer`,
      { roundIndex: 0, answerIndex: q0.correctIndex },
      studentTok,
    );
    expect(dupRes.status).toBe(400);

    // Teacher advances to round 1
    const advRes = await post(`/classes/${classId}/arena/advance`, {}, teacherTok);
    expect(advRes.status).toBe(200);
    const advJson = (await advRes.json()) as any;
    expect(advJson.arena.roundIndex).toBe(1);
    expect(advJson.arena.status).toBe("active");

    // Teacher ends the blitz
    const endRes = await post(`/classes/${classId}/arena/advance`, { end: true }, teacherTok);
    expect(endRes.status).toBe(200);
    const endJson = (await endRes.json()) as any;
    expect(endJson.arena.status).toBe("ended");
  });

  it("1-Click Lesson Gamifier synthesizes summary, gateTask, criteria, 3 spaced moments (>=120s gap), and 4 FSRS flashcards", async () => {
    const res = await post(`/courses/${courseId}/lessons/${lessonId}/gamify`, {}, teacherTok);
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.summary).toContain("Reflection and Mirrors");
    expect(data.gateTask).toBeTruthy();
    expect(Array.isArray(data.criteria)).toBe(true);
    expect(data.criteria.length).toBeGreaterThanOrEqual(3);
    expect(data.momentsGenerated).toBe(3);
    expect(data.cardsGenerated).toBe(4);
    expect(data.moments.length).toBe(3);
    // Verify 2-minute rule (120s gap between moments)
    expect(data.moments[1].atSec - data.moments[0].atSec).toBeGreaterThanOrEqual(120);
    expect(data.moments[2].atSec - data.moments[1].atSec).toBeGreaterThanOrEqual(120);

    // Verify lesson metadata persisted on course lesson
    const updatedLesson = courses.courseById(courseId)!.lessons.find((l) => l.id === lessonId)!;
    expect(updatedLesson.summary).toBe(data.summary);
    expect(updatedLesson.gateTask).toBe(data.gateTask);
    expect(updatedLesson.criteria).toEqual(data.criteria);
  });

  it("records timeline telemetry in 30s buckets and computes bottleneck heatmap with hotspot recommendations", async () => {
    // Student posts rewind and pause events around 120s-145s (bucket 120s)
    for (let i = 0; i < 3; i++) {
      const r = await post(`/courses/${courseId}/lessons/${lessonId}/telemetry`, { kind: "rewind", atSec: 125 }, studentTok);
      expect(r.status).toBe(200);
    }
    for (let i = 0; i < 2; i++) {
      const r = await post(`/courses/${courseId}/lessons/${lessonId}/telemetry`, { kind: "moment_fail", atSec: 135 }, studentTok);
      expect(r.status).toBe(200);
    }
    await post(`/courses/${courseId}/lessons/${lessonId}/telemetry`, { kind: "pause", atSec: 140 }, studentTok);

    // Teacher fetches the bottleneck heatmap
    const hmRes = await get(`/courses/${courseId}/lessons/${lessonId}/heatmap`, teacherTok);
    expect(hmRes.status).toBe(200);
    const hm = (await hmRes.json()) as any;
    expect(hm.lessonId).toBe(lessonId);
    expect(Array.isArray(hm.buckets)).toBe(true);

    const b120 = hm.buckets.find((b: any) => b.bucketSec === 120);
    expect(b120).toBeTruthy();
    expect(b120.rewinds).toBe(3);
    expect(b120.momentFails).toBe(2);
    expect(b120.pauses).toBe(1);
    // frictionScore = rewinds*2 + momentFails*3 + pauses = 6 + 6 + 1 = 13
    expect(b120.frictionScore).toBe(13);
    expect(b120.severity).toBe("high");
    expect(hm.hotspots.length).toBeGreaterThanOrEqual(1);
    expect(hm.hotspots[0].bucketSec).toBe(120);
    expect(hm.hotspots[0].recommendation).toContain("02:00");
  });
});
