import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { secretMomentOf, SECRET_MIN_LESSON_SEC } from "../src/albums";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { createCourse, enroll, publishCourse } from "../src/courses";
import { serverIdentity } from "../src/classerver";

describe("secret moment", () => {
  it("is deterministic per learner+lesson, inside the middle of the lesson, none for short lessons", () => {
    const a = secretMomentOf("u1", "l1", 600)!, b = secretMomentOf("u1", "l1", 600)!, c = secretMomentOf("u2", "l1", 600)!;
    expect(a).toEqual(b);
    expect(a.atSec).toBeGreaterThanOrEqual(120);
    expect(a.atSec).toBeLessThanOrEqual(480);
    expect(a.atSec === c.atSec && a.x === c.x).toBe(false);
    expect(secretMomentOf("u1", "l1", SECRET_MIN_LESSON_SEC - 1)).toBeNull();
  });
});

describe("unlocks, albums and secrets API", () => {
  const stores = makeStores();
  let server: Server;
  let base = "", tok = "", courseId = "", userId = "";
  let lessonIds: string[] = [];

  beforeAll(async () => {
    const teacher = register(stores.store, { region: "in", email: "alb-t@example.com", displayName: "T", password: "pw-123456", birthYear: 1990 });
    const st = register(stores.store, { region: "in", email: "alb-s@example.com", displayName: "Asha", password: "pw-123456", birthYear: 2000 });
    userId = st.id;
    const c = createCourse(stores.courses, teacher.id, { title: "Lighting", region: "in" });
    publishCourse(stores.courses, c, [1, 2, 3, 4].map((i) => ({ title: `Lesson ${i}`, durationSec: i === 4 ? 30 : 300, packageUri: `pkg://l/${i}` })));
    courseId = c.id;
    lessonIds = stores.courses.courseById(courseId)!.lessons.map((l) => l.id);
    enroll(stores.courses, st.id, courseId, "in");
    tok = issueSession(stores.store, st, "in", stores.schools).token;
    server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
    await new Promise<void>((r) => server.once("listening", () => r()));
    const a = server.address();
    base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  });
  afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
  afterEach(() => { vi.useRealTimers(); });

  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${base}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${tok}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: await r.json() as any };
  };
  const finish = (lessonId: string) => stores.progress.put({ userId, courseId, lessonId, state: "watched", positionSec: 300, updatedAt: Date.now() } as any);

  it("pets open after the first lesson, alchemy in the middle of the course", async () => {
    let u = (await call("GET", "/me/unlocks")).body.features;
    expect(u.pets.unlocked).toBe(false);
    expect(u.alchemy).toMatchObject({ unlocked: false, progress: { done: 0, total: 4, need: 2 } });
    finish(lessonIds[0]!);
    u = (await call("GET", "/me/unlocks")).body.features;
    expect(u.pets.unlocked).toBe(true);
    expect(u.alchemy.unlocked).toBe(false);
    finish(lessonIds[1]!);
    expect((await call("GET", "/me/unlocks")).body.features.alchemy.unlocked).toBe(true);
  });

  it("album lists every lesson slot; finished lessons have their card; secret titles hidden until found", async () => {
    const list = await call("GET", "/me/albums");
    // two lessons were finished in the test above → their cards are in the album
    expect(list.body.albums[0]).toMatchObject({ courseId, found: 2, total: 4, secretsFound: 0, secretsTotal: 3 });
    const a = (await call("GET", `/me/albums/${courseId}`)).body.album;
    expect(a.sections.find((s: any) => s.id === "lesson").slots).toHaveLength(4);
    const secrets = a.sections.find((s: any) => s.id === "secret").slots;
    expect(secrets.every((s: any) => s.title === "???" && !s.found)).toBe(true);
  });

  it("a secret is found by watching: no claim before the moment, one card, once", async () => {
    const lid = lessonIds[0]!;
    expect((await call("POST", `/me/secret/${courseId}/${lid}/claim`)).body.error).toBe("NOT_ARMED");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-08T10:00:00Z"));
    const s = (await call("GET", `/me/secret/${courseId}/${lid}`)).body.secret;
    expect(s.atSec).toBeGreaterThan(0);
    expect(s).not.toHaveProperty("reward");
    // claiming right away (without watching) is refused
    expect((await call("POST", `/me/secret/${courseId}/${lid}/claim`)).body.error).toBe("TOO_EARLY");
    // re-opening the lesson does not restart the clock
    await call("GET", `/me/secret/${courseId}/${lid}`);
    vi.setSystemTime(new Date(Date.parse("2026-11-08T10:00:00Z") + s.atSec * 1000 + 2000));
    const ok = await call("POST", `/me/secret/${courseId}/${lid}/claim`);
    expect(ok.status).toBe(201);
    expect(ok.body.card).toMatchObject({ rarity: "rare", title: expect.stringContaining("Secret") });
    expect((await call("POST", `/me/secret/${courseId}/${lid}/claim`)).body.error).toBe("ALREADY_FOUND");
    expect((await call("GET", `/me/secret/${courseId}/${lid}`)).body).toEqual({ secret: null, found: true });
    vi.useRealTimers();
    const a = (await call("GET", `/me/albums/${courseId}`)).body.album;
    expect(a.secretsFound).toBe(1);
    expect(a.sections.find((x: any) => x.id === "secret").slots.find((x: any) => x.found).title).toContain("Secret");
  });

  it("deck: items and pets as cards in their own families; every item kind shown, also with 0", async () => {
    const { grantItem } = await import("../src/items");
    grantItem(stores.gamify, { userId, courseId, kind: "potion", sourceId: "test:1" });
    grantItem(stores.gamify, { userId, courseId, kind: "potion", sourceId: "test:2" });
    const d = (await call("GET", "/me/deck")).body;
    expect(d.items.map((i: any) => [i.family, i.kind, i.count])).toEqual([["item", "potion", 2], ["item", "shield", 0], ["item", "insight", 0]]);
    expect(d.items[1].howToGet).toBeTruthy();
    expect(Array.isArray(d.companions)).toBe(true);
    expect(d.companions.every((c: any) => c.family === "companion")).toBe(true);
  });

  it("short lessons have no secret; other learners' courses are closed", async () => {
    expect((await call("GET", `/me/secret/${courseId}/${lessonIds[3]}`)).body).toEqual({ secret: null, found: false });
    const other = createCourse(stores.courses, userId, { title: "Not mine", region: "in" });
    expect((await call("GET", `/me/albums/${other.id}`)).status).toBe(403);
  });
});
