import { expect, it, vi } from "vitest";
import { apiFor, makeStores } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { createCourse, publishCourse } from "../src/courses";
import { seedDemo } from "../src/demo-seed";

it("demo classmates share boss damage, support and a persisted open question", async () => {
  process.env.RATE_LIMIT_PER_MIN = "5000";
  const stores = makeStores();
  const server = apiFor(stores, {}, serverIdentity()).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as { port: number }).port;
  const quiet = vi.spyOn(console, "log").mockImplementation(() => {});
  const request = async (path: string, token?: string, body?: object) => {
    const res = await fetch(`http://localhost:${port}${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    expect(res.ok).toBe(true);
    return res.json();
  };
  try {
    await seedDemo(port, stores.store, stores.courses, createCourse, publishCourse, {
      packages: stores.packages,
      gameMaster: stores.gameMaster,
      gates: stores.gates,
      battleCards: stores.battleCards,
    });
    const teacherId = stores.store.userByEmail("ru", "teacher@demo.ru")!.id;
    const demoCourses = stores.courses.coursesOf(teacherId);
    expect(demoCourses).toHaveLength(1);
    expect(demoCourses[0]?.lessons).toHaveLength(11);
    expect(demoCourses[0]!.lessons.every((lesson) => stores.packages.forLesson(lesson.id))).toBe(true);
    expect(stores.battleCards.all()).toHaveLength(6);
    expect(stores.gates.gatesOf(demoCourses[0]!.id)).toHaveLength(3);
    const users = stores.store.rolesAll().filter((r) => r.kind === "student")
      .map((r) => stores.store.userById(r.userId)!).filter((u) => ["Аня", "Тимур"].includes(u.displayName));
    const tokens = new Map<string, string>();
    for (const u of users) tokens.set(u.displayName, (await request("/auth/login", undefined,
      { email: u.email, region: "ru", password: "demo-pass-123" })).token);
    const anya = tokens.get("Аня")!, timur = tokens.get("Тимур")!;
    expect(anya).toBeTruthy(); expect(timur).toBeTruthy();
    const { raids } = await request("/me/raids", anya);
    expect(raids).toHaveLength(1);
    const path = `/me/raids/${raids[0].id}`;
    const initial = await request(path, anya);
    expect(initial.party.mates).toHaveLength(4);
    expect(initial.boss.hp).toBe(24);
    const right: Record<string, number> = {
      "В какой панели показаны объекты текущего уровня?": 0,
      "Как проверить, проходит ли персонаж через проём?": 1,
      "Как убедиться, что изменения уровня сохранены?": 2,
    };
    const q = (await request(`${path}/question`, anya, { action: "attack" })).question;
    expect(q).not.toHaveProperty("correct");
    expect((await request(path, anya)).question.id).toBe(q.id);
    await request(`${path}/answer`, anya, { qid: q.id, answer: right[q.prompt] });
    expect((await request(path, timur)).boss.hp).toBe(22);
    const target = initial.party.mates.find((m: { name: string }) => m.name === "Тимур").handle;
    const help = (await request(`${path}/question`, anya, { action: "support", target })).question;
    await request(`${path}/answer`, anya, { qid: help.id, answer: right[help.prompt] });
    const protectedTimur = await request(path, timur);
    expect(protectedTimur.me.shield).toBe(true);
    expect(protectedTimur.boss.hp).toBe(22);
    // The boss now answers back: once its rhythm comes round it asks a question of
    // its own, and that turn is spent repelling it rather than attacking.
    let bossTurns = 0;
    for (let turn = 0; turn < 30; turn++) {
      const token = turn % 2 ? anya : timur;
      const view = await request(path, token);
      if (view.boss.hp === 0) break;
      const question = (await request(`${path}/question`, token, { action: "attack" })).question;
      if (question.action === "boss") bossTurns++;
      await request(`${path}/answer`, token, { qid: question.id, answer: right[question.prompt] ?? 0 });
    }
    expect(bossTurns).toBeGreaterThan(0);
    expect((await request(path, anya)).boss).toMatchObject({ hp: 0, won: true });
    expect((await request(path, timur)).boss).toMatchObject({ hp: 0, won: true });
  } finally {
    quiet.mockRestore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 30_000);

it("every weak point is a lesson the raid can ask about, and aiming at it asks on that topic", async () => {
  process.env.RATE_LIMIT_PER_MIN = "5000";
  const stores = makeStores();
  const server = apiFor(stores, {}, serverIdentity()).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as { port: number }).port;
  const quiet = vi.spyOn(console, "log").mockImplementation(() => {});
  const request = async (path: string, token?: string, body?: object) => {
    const res = await fetch(`http://localhost:${port}${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    expect(res.ok).toBe(true);
    return res.json();
  };
  try {
    await seedDemo(port, stores.store, stores.courses, createCourse, publishCourse, {
      packages: stores.packages, gameMaster: stores.gameMaster, gates: stores.gates, battleCards: stores.battleCards,
    });
    const asha = stores.store.rolesAll().filter((r) => r.kind === "student")
      .map((r) => stores.store.userById(r.userId)!).find((u) => u.displayName === "Аня")!;
    const token = (await request("/auth/login", undefined, { email: asha.email, region: "ru", password: "demo-pass-123" })).token;
    const { raids } = await request("/me/raids", token);
    const path = `/me/raids/${raids[0].id}`;
    const view = await request(path, token);
    const raid = stores.dungeons.raids.raidById(raids[0].id)!;
    const lessonByTitle = new Map(stores.courses.courseById(raid.courseId)!.lessons.map((l) => [l.title, l.id]));
    const askable = new Set(raid.questions.map((q) => q.lessonId).filter(Boolean));
    expect(view.boss.zones.length).toBeGreaterThan(0);
    for (const zone of view.boss.zones) {
      const lessonId = lessonByTitle.get(zone.title);
      expect(lessonId && askable.has(lessonId)).toBe(true);
      const q = (await request(`${path}/question`, token, { action: "attack", zoneId: zone.id })).question;
      expect(q.zoneId).toBe(zone.id);
      expect(raid.questions.find((x) => x.id === q.id)?.lessonId).toBe(lessonId);
      await request(`${path}/answer`, token, { qid: q.id, answer: 0 });
    }
    // a teacher question may only name a lesson of the raid's own course
    const teacher = (await request("/auth/login", undefined, { email: "teacher@demo.ru", region: "ru", password: "demo-pass-123" })).token;
    const classId = raid.classId, schoolId = raid.schoolId;
    const bad = await fetch(`http://localhost:${port}/schools/${schoolId}/classes/${classId}/raids`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${teacher}` },
      body: JSON.stringify({ title: "Bad", courseId: raid.courseId, creatureId: "dustmoth", usePool: false,
        questions: [{ prompt: "Q", options: ["A", "B"], correct: 0, lessonId: "no-such-lesson" }] }),
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("LESSON_NOT_IN_COURSE");
  } finally {
    quiet.mockRestore();
    server.close();
  }
});
