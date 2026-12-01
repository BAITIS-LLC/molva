import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { apiFor, makeStores } from "../src/boot";
import { issueSession, register } from "../src/auth";
import { serverIdentity } from "../src/classerver";
import { activateCard, checkUnitCard, memCollectionStore, reviewUnitCard, trophyCard } from "../src/rpg";
import {
  bundledKnowledgeLibrary,
  materializeKnowledgeCards,
  memKnowledgeStore,
  parseKnowledgeLibrary,
  type KnowledgeLibrary,
} from "../src/knowledge";
import { hydrateKnowledge, PgWriter, wireKnowledge, wireWriteThrough, type Q } from "../src/pg";

const library: KnowledgeLibrary = {
  id: "divo-test-v1",
  title: "Знания DIVO",
  decks: [{ id: "games-story", title: "Сюжет и персонажи", cardIds: ["divo-test-unit"] }],
  cards: [{
    id: "divo-test-unit",
    sourceUnitId: "test-unit",
    title: "Осмысленный выбор",
    summary: "Выбор проявляется в последствиях для игрока.",
    deckId: "games-story",
    source: { bookId: "test-book", title: "Тестовая книга", author: "Автор", locator: "Глава 1" },
    rarity: "uncommon",
    value: 3,
    difficulty: 2,
    level: "workshop",
    tracks: ["game_design"],
    selection: "topic_games",
    applications: ["Спроектировать развилку в своей игре."],
    activationQuestions: [
      { id: 1, prompt: "Что делает выбор осмысленным?", kind: "diagnostic" },
      { id: 2, prompt: "Какой выбор был в вашей последней игре?", kind: "diagnostic" },
      { id: 3, prompt: "Опишите две развилки для текущего проекта.", kind: "practice" },
    ],
  }],
};

describe("knowledge library import", () => {
  it("loads the complete bundled library with its runtime identity", () => {
    const bundled = bundledKnowledgeLibrary();
    expect(bundled.id).toBe("divo-games-animation-2026");
    expect(bundled.title).toBe("Знания: видеоигры и анимация");
    expect(bundled.decks).toHaveLength(5);
    expect(bundled.cards).toHaveLength(676);
    expect(bundled.cards.every((card) => card.activationQuestions.length === 3)).toBe(true);
  });

  it("rejects a card that points at a missing deck", () => {
    const broken = structuredClone(library);
    broken.cards[0]!.deckId = "missing-deck";
    expect(parseKnowledgeLibrary({ schema: "molva-knowledge-decks/v1", ...broken })).toEqual({ error: "UNKNOWN_DECK" });
  });

  it("rejects duplicate activation questions within a card", () => {
    const broken = structuredClone(library);
    broken.cards[0]!.activationQuestions[2]!.prompt = broken.cards[0]!.activationQuestions[0]!.prompt;
    expect(parseKnowledgeLibrary({ schema: "molva-knowledge-decks/v1", ...broken })).toEqual({ error: "DUPLICATE_QUESTION" });
  });

  it("rejects incorrectly typed rarity, difficulty, and level values", () => {
    const rarity = structuredClone(library) as any;
    rarity.cards[0].rarity = ["common"];
    expect(parseKnowledgeLibrary({ schema: "molva-knowledge-decks/v1", ...rarity })).toEqual({ error: "BAD_RARITY" });
    const difficulty = structuredClone(library) as any;
    difficulty.cards[0].difficulty = "2";
    expect(parseKnowledgeLibrary({ schema: "molva-knowledge-decks/v1", ...difficulty })).toEqual({ error: "BAD_DIFFICULTY" });
    const level = structuredClone(library) as any;
    level.cards[0].level = ["basics"];
    expect(parseKnowledgeLibrary({ schema: "molva-knowledge-decks/v1", ...level })).toEqual({ error: "BAD_LEVEL" });
  });

  it("uses batch insertion when the collection supports it", () => {
    const stores = makeStores();
    stores.knowledge.put(library);
    const base = memCollectionStore();
    const collection = {
      ...base,
      add: () => { throw new Error("single-card insert should not be used"); },
      addMany: (userId: string, cards: Parameters<NonNullable<typeof base.addMany>>[1]) => base.addMany!(userId, cards),
    };
    expect(materializeKnowledgeCards(stores.knowledge, collection, "student-1", 1000)).toBe(1);
    expect(base.byUnit("student-1", "divo-test-unit")?.courseId).toBe("global");
  });

  it("writes a batch of personal cards in one PostgreSQL insert", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const q: Q = { async query(sql: string, params: unknown[] = []) { calls.push({ sql, params }); return { rows: [] }; } };
    const stores = makeStores();
    const writer = new PgWriter(q);
    const args: unknown[] = Array.from({ length: 31 }, () => undefined);
    args[0] = writer;
    args[1] = stores.store;
    args[2] = stores.courses;
    args[3] = stores.progress;
    args[4] = stores.packages;
    args[30] = stores.collection;
    Reflect.apply(wireWriteThrough, undefined, args);
    const cards = ["one", "two"].map((id) => trophyCard("student-1", "global", id, { id, title: id }, { rarity: "common", mastery: 0 }, 1000));
    expect(stores.collection.addMany!("student-1", cards)).toBe(2);
    await writer.drain();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.sql.match(/\(\$\d+,/g)).toHaveLength(2);
    expect(calls[0]!.params).toHaveLength(44);
  });

  it("materializes signed personal cards once and preserves existing progress", () => {
    const stores = makeStores();
    const parsed = parseKnowledgeLibrary({ schema: "molva-knowledge-decks/v1", ...library });
    expect(parsed).toEqual({ value: library });
    if ("error" in parsed) throw new Error(parsed.error);
    stores.knowledge.put(parsed.value);
    expect(materializeKnowledgeCards(stores.knowledge, stores.collection, "student-1", 1000)).toBe(1);
    const first = stores.collection.byUnit("student-1", "divo-test-unit")!;
    expect(first.courseId).toBe("global");
    expect(first.rarity).toBe("uncommon");
    expect(checkUnitCard(first).ok).toBe(true);

    const progressed = activateCard(activateCard(activateCard(reviewUnitCard(first, 3, 1500), true, 1600), true, 1700), true, 1800);
    stores.collection.replace("student-1", progressed);
    expect(materializeKnowledgeCards(stores.knowledge, stores.collection, "student-1", 2000)).toBe(0);
    expect(stores.collection.byUnit("student-1", "divo-test-unit")).toMatchObject({ mastery: 30, activationLevel: 4 });
  });

  it("persists the library as one versioned row and hydrates it", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const q: Q = { async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return { rows: sql.startsWith("select") ? [{ id: library.id, definition_json: JSON.stringify({ schema: "molva-knowledge-decks/v1", ...library }), updated_at: "1000" }] : [] };
    } };
    const store = memKnowledgeStore();
    const writer = new PgWriter(q);
    wireKnowledge(writer, store);
    store.put(library);
    await writer.drain();
    expect(calls[0]!.sql).toContain("insert into knowledge_libraries");
    expect(calls[0]!.params[0]).toBe(library.id);

    const restored = memKnowledgeStore();
    expect(await hydrateKnowledge(q, restored)).toBe(true);
    expect(restored.current()).toEqual(library);
  });

  it("reports when no persisted library exists", async () => {
    const q: Q = { async query() { return { rows: [] }; } };
    expect(await hydrateKnowledge(q, memKnowledgeStore())).toBe(false);
  });
});

describe("teacher knowledge API and student card grants", () => {
  let srv: Server;
  let baseUrl = "";
  const stores = makeStores();
  const tok: Record<string, string> = {};

  const call = async (who: string, method: string, path: string) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...(tok[who] ? { authorization: `Bearer ${tok[who]}` } : {}) },
    });
    return { status: response.status, body: await response.json() as any };
  };

  beforeAll(async () => {
    stores.knowledge.put(library);
    for (const name of ["teacher", "pending", "learner"]) {
      const user = register(stores.store, { region: "in", email: `${name}-knowledge@example.com`, displayName: name, password: "password123", birthYear: 1990 });
      tok[name] = issueSession(stores.store, user, "in", stores.schools).token;
    }
    stores.store.putRole({ userId: stores.store.userByEmail("in", "teacher-knowledge@example.com")!.id, kind: "teacher", scope: {} });
    stores.store.putRole({ userId: stores.store.userByEmail("in", "pending-knowledge@example.com")!.id, kind: "teacher_pending", scope: {} });
    srv = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => srv.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  });

  afterAll(async () => { await new Promise<void>((resolve) => srv.close(() => resolve())); });

  it("allows only an approved teacher to read the knowledge library", async () => {
    expect((await call("anonymous", "GET", "/knowledge")).status).toBe(401);
    expect((await call("learner", "GET", "/knowledge")).status).toBe(403);
    expect((await call("pending", "GET", "/knowledge")).status).toBe(403);
    const allowed = await call("teacher", "GET", "/knowledge");
    expect(allowed.status).toBe(200);
    expect(allowed.body.library.cards[0].activationQuestions).toHaveLength(3);
  });

  it("adds the library cards to a learner collection without duplicating them", async () => {
    expect((await call("learner", "GET", "/me")).status).toBe(200);
    expect((await call("learner", "GET", "/me/collection")).body.cards).toHaveLength(1);
    expect((await call("learner", "GET", "/me/collection")).body.cards).toHaveLength(1);
    expect((await call("teacher", "GET", "/me/collection")).body.cards).toHaveLength(0);
  });
});
