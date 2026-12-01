import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  battleCardActivationFailure,
  defaultBattleCardGrades,
  memBattleCardStore,
  resolveBattleCardGrade,
  syncBattleCardsForScenario,
  validateBattleCard,
  type BattleCardTemplate,
} from "../src/battle-cards";
import { activateCard, memCollectionStore, signUnitCard, unitCardDrop } from "../src/rpg";
import { cardQuestion } from "../src/card-questions";
import { makeStores, apiFor, attachPg } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { createCourse } from "../src/courses";
import { makeRaid } from "../src/raid";
import { serverIdentity } from "../src/classerver";
import type { Q } from "../src/pg";

const grade = (index: number) => ({
  id: `custom-${index}`,
  label: `Ступень ${index}`,
  questionType: index % 2 ? "truefalse" as const : "solve" as const,
  power: index,
  shield: index % 3 === 0 ? 1 : 0,
  heal: index % 4,
  rider: null,
  values: { gwent_strength: index * 2 },
});

const payload = () => ({
  scope: "global",
  courseId: null,
  title: "Щит Архимеда",
  description: "Общая карта для разных боевых правил",
  type: "siege_totem",
  rarity: "rare",
  cover: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 10 10\"><rect width=\"10\" height=\"10\"/></svg>",
  scenarios: ["raid", "gwent", "castle_siege", "future_mode"],
  conditions: [{ kind: "min_grade", value: 1 }, { kind: "custom_rule", value: 3 }],
  parameters: { staminaCost: 0, tags: ["hero", "ranged"], values: { siege_power: 7 } },
  grades: [grade(1)],
});

const template = (overrides: Partial<BattleCardTemplate> = {}): BattleCardTemplate => {
  const checked = validateBattleCard(payload());
  if ("error" in checked) throw new Error(checked.error);
  return {
    ...checked.value,
    id: "template-1",
    createdByUserId: "teacher-1",
    createdAt: 100,
    updatedAt: 100,
    version: 1,
    ...overrides,
  };
};

describe("shared battle-card definition", () => {
  it("accepts custom scenario adapters, numeric values and more than ten grades", () => {
    const checked = validateBattleCard({ ...payload(), grades: Array.from({ length: 14 }, (_, i) => grade(i + 1)) });
    expect("value" in checked).toBe(true);
    if (!("value" in checked)) return;
    expect(checked.value.type).toBe("siege_totem");
    expect(checked.value.scenarios).toContain("future_mode");
    expect(checked.value.parameters.values).toEqual({ siege_power: 7 });
    expect(checked.value.grades).toHaveLength(14);
    expect(checked.value.grades[10]?.values?.gwent_strength).toBe(22);
  });

  it("rejects executable or remotely loaded cover art", () => {
    expect(validateBattleCard({ ...payload(), cover: "<svg onload=\"alert(1)\"/>" })).toEqual({ error: "BAD_COVER" });
    expect(validateBattleCard({ ...payload(), cover: "<svg><script>alert(1)</script></svg>" })).toEqual({ error: "BAD_COVER" });
    expect(validateBattleCard({ ...payload(), cover: "<svg><image href=\"https://example.com/x.png\"/></svg>" })).toEqual({ error: "BAD_COVER" });
    expect("value" in validateBattleCard({ ...payload(), cover: "data:image/webp;base64,UklGRgAAAABXRUJQ" })).toBe(true);
  });

  it("resolves arbitrary grades and evaluates built-in activation conditions", () => {
    const card = template({ grades: [grade(1), grade(2), grade(3)] });
    expect(resolveBattleCardGrade(card, 2)).toMatchObject({ power: 2, maxLevel: 3, questionType: "solve" });
    expect(battleCardActivationFailure(template({ conditions: [{ kind: "boss_phase", value: 2 }] }), { bossPhase: 1, stamina: 3, grade: 1, uses: 0 })).toBe("BOSS_PHASE_2");
    expect(battleCardActivationFailure(template({ conditions: [{ kind: "min_stamina", value: 2 }] }), { bossPhase: 1, stamina: 1, grade: 1, uses: 0 })).toBe("MIN_STAMINA_2");
    expect(battleCardActivationFailure(template({ conditions: [{ kind: "uses_less_than", value: 2 }] }), { bossPhase: 1, stamina: 3, grade: 1, uses: 2 })).toBe("USES_EXHAUSTED");
  });

  it("materializes one personal progress card and never resets earned mastery", () => {
    const templates = memBattleCardStore(), collection = memCollectionStore();
    const original = template({ grades: defaultBattleCardGrades() });
    templates.put(original);
    syncBattleCardsForScenario(collection, templates, "student-1", "course-1", "raid");
    const unitId = "template:template-1:course-1";
    const owned = collection.byUnit("student-1", unitId)!;
    // earned progress arrives signed, with an evidence event (unsigned patches are flagged by the store)
    collection.replace("student-1", signUnitCard({ ...owned, activationLevel: 7, mastery: 63, failureStreak: 1 }, "student-1", Date.now(), { k: "activate", at: Date.now(), ok: true, lvl: 7, m: 63 }));
    templates.put({ ...original, title: "Новое название", cover: "<svg xmlns=\"http://www.w3.org/2000/svg\"><circle r=\"5\"/></svg>", grades: Array.from({ length: 12 }, (_, i) => grade(i + 1)) });
    syncBattleCardsForScenario(collection, templates, "student-1", "course-1", "raid");
    expect(collection.byUnit("student-1", unitId)).toMatchObject({ title: "Новое название", activationLevel: 7, mastery: 63, failureStreak: 1, templateId: "template-1" });
    templates.put({ ...original, grades: [grade(1), grade(2)] });
    syncBattleCardsForScenario(collection, templates, "student-1", "course-1", "raid");
    expect(collection.byUnit("student-1", unitId)).toMatchObject({ activationLevel: 2, mastery: 63 });
  });

  it("supports a custom level cap and question type without changing legacy defaults", () => {
    const legacy = unitCardDrop("student", "course", "lesson", { id: "unit", title: "Дроби" });
    expect(activateCard({ ...legacy, activationLevel: 10 }, true).activationLevel).toBe(10);
    expect(activateCard({ ...legacy, activationLevel: 10 }, true, 100, null, 14).activationLevel).toBe(11);
    const custom = cardQuestion({ ...legacy, activationLevel: 11 }, 11, undefined, { questionType: "solve", maxLevel: 14 });
    expect(custom).toMatchObject({ level: 11, type: "solve" });
  });
});

describe("battle-card API", () => {
  const stores = makeStores();
  let server: Server;
  let base = "";
  let teacherToken = "", otherTeacherToken = "", studentToken = "";
  let teacherId = "", otherTeacherId = "", studentId = "", courseId = "";

  beforeAll(async () => {
    const teacher = register(stores.store, { region: "us", email: "cards-teacher@example.com", displayName: "Teacher", password: "pw-123456", birthYear: 1990 });
    const other = register(stores.store, { region: "us", email: "cards-other@example.com", displayName: "Other", password: "pw-123456", birthYear: 1990 });
    const student = register(stores.store, { region: "us", email: "cards-student@example.com", displayName: "Student", password: "pw-123456", birthYear: 1990 });
    teacherId = teacher.id; otherTeacherId = other.id; studentId = student.id;
    stores.store.putRole({ userId: teacherId, kind: "teacher", scope: {} });
    stores.store.putRole({ userId: otherTeacherId, kind: "teacher", scope: {} });
    teacherToken = issueSession(stores.store, teacher, "us", stores.schools).token;
    otherTeacherToken = issueSession(stores.store, other, "us", stores.schools).token;
    studentToken = issueSession(stores.store, student, "us", stores.schools).token;
    courseId = createCourse(stores.courses, teacherId, { title: "Geometry", region: "us" }).id;
    server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const request = async (method: string, path: string, token: string, body?: unknown) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() as any };
  };

  it("enforces ownership, saves custom definitions, versions updates and archives without deletion", async () => {
    const coursePayload = { ...payload(), scope: "course", courseId, grades: Array.from({ length: 12 }, (_, i) => grade(i + 1)) };
    expect((await request("POST", "/battle-cards", studentToken, coursePayload)).status).toBe(403);
    expect((await request("POST", "/battle-cards", otherTeacherToken, coursePayload)).status).toBe(403);
    const created = await request("POST", "/battle-cards", teacherToken, coursePayload);
    expect(created.status).toBe(201);
    expect(created.body.card.grades).toHaveLength(12);
    expect(created.body.card.type).toBe("siege_totem");
    expect(created.body.card.parameters.staminaCost).toBe(0);
    const id = created.body.card.id as string;

    expect((await request("PUT", `/battle-cards/${id}`, otherTeacherToken, created.body.card)).status).toBe(403);
    const changed = { ...created.body.card, title: "Щит новой формулы", grades: [...created.body.card.grades, grade(13)] };
    const updated = await request("PUT", `/battle-cards/${id}`, teacherToken, changed);
    expect(updated.status).toBe(200);
    expect(updated.body.card.version).toBe(2);
    expect(updated.body.card.grades).toHaveLength(13);
    expect((await request("PUT", `/battle-cards/${id}`, teacherToken, { ...updated.body.card, scope: "global", courseId: null })).body.error).toBe("IMMUTABLE_SCOPE");

    const listed = await request("GET", `/battle-cards?courseId=${courseId}`, teacherToken);
    expect(listed.body.cards).toHaveLength(1);
    expect(listed.body.cards[0].title).toBe("Щит новой формулы");
    expect((await request("GET", `/battle-cards?courseId=${courseId}`, studentToken)).status).toBe(403);
    expect((await request("DELETE", `/battle-cards/${id}`, studentToken)).status).toBe(403);
    const archived = await request("DELETE", `/battle-cards/${id}`, teacherToken);
    expect(archived.status).toBe(200);
    expect(archived.body.card).toMatchObject({ archived: true, version: 3 });
    expect(stores.battleCards.byId(id)?.grades).toHaveLength(13);
    expect(otherTeacherId).toBeTruthy();
    expect(studentId).toBeTruthy();
  });

  it("activates a teacher-authored card in a real raid with custom grades, zero cost and effects", async () => {
    const admin = register(stores.store, { region: "us", email: "cards-raid-admin@example.com", displayName: "Admin", password: "pw-123456", birthYear: 1990 });
    stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
    const adminToken = issueSession(stores.store, admin, "us", stores.schools).token;
    const school = (await request("POST", "/schools", adminToken, { name: "Card school", region: "us" })).body.school;
    stores.store.putRole({ userId: teacherId, kind: "teacher", scope: { schoolId: school.id } });
    const cls = (await request("POST", `/schools/${school.id}/classes`, adminToken, { name: "5A", teacherIds: [teacherId], courseIds: [courseId] })).body.class;
    const pupil = (await request("POST", `/schools/${school.id}/roster`, adminToken, { students: [{ alias: "Ash", ageBand: 13, classId: cls.id }] })).body.students[0];
    await request("POST", `/schools/${school.id}/consents`, adminToken, { studentId: pupil.userId, kind: "base", formReceived: true });
    await request("POST", "/auth/activate", "", { code: pupil.code, password: "pw-123456" });
    const pupilToken = (await request("POST", "/auth/login", "", { region: "us", email: `st-${pupil.userId}@school.local`, password: "pw-123456" })).body.token as string;

    const authored = await request("POST", "/battle-cards", teacherToken, {
      ...payload(), scope: "course", courseId, title: "Щит Архимеда",
      compatibility: { kind: "specialized", actions: ["attack"] },
      conditions: [{ kind: "min_grade", value: 1 }, { kind: "uses_less_than", value: 2 }],
      grades: [
        {
          ...grade(1), questionType: "freetext", power: 4, shield: 1, heal: 1,
          question: { prompt: "Which panel lists actors in the open level?", answer: "Outliner" },
        },
        { ...grade(2), questionType: "freetext", power: 7, shield: 1, heal: 1 },
        ...Array.from({ length: 10 }, (_, i) => grade(i + 3)),
      ],
    });
    expect(authored.status).toBe(201);
    const raid = makeRaid({ id: "custom-card-raid", schoolId: school.id, classId: cls.id, courseId, creatureId: "manticore", title: "Custom card raid", opensAt: 0, closesAt: Date.now() + 60_000, createdByUserId: teacherId, now: Date.now() },
      [{ id: "raid-q", prompt: "2 + 2?", options: ["3", "4"], correct: 1, source: "teacher" }]);
    if ("error" in raid) throw new Error(raid.error);
    stores.dungeons.raids.putRaid(raid);

    const initial = await request("GET", `/me/raids/${raid.id}`, pupilToken);
    expect(initial.status).toBe(200);
    expect((await request("POST", `/me/raids/${raid.id}/role`, pupilToken, { role: "sage" })).status).toBe(200);
    expect(initial.body.hand).toHaveLength(1);
    const hand = initial.body.hand[0];
    expect(hand).toMatchObject({ templateId: authored.body.card.id, activationLevel: 1, maxLevel: 12, questionType: "freetext", power: 4, staminaCost: 0 });
    stores.dungeons.raids.member(raid.id, pupil.userId)!.stamina = 0;
    const question = await request("GET", `/me/raids/${raid.id}/card/${hand.id}/question`, pupilToken);
    expect(question.status).toBe(200);
    expect(question.body.question).toMatchObject({ level: 1, type: "freetext", prompt: "Which panel lists actors in the open level?" });
    expect(JSON.stringify(question.body)).not.toContain("answerMac");
    const answered = await request("POST", `/me/raids/${raid.id}/card/${hand.id}/answer`, pupilToken, { answer: "Outliner" });
    expect(answered.status).toBe(200);
    expect(answered.body).toMatchObject({ correct: true, level: 2, leveledUp: true, power: 4, shieldGranted: true, healingGranted: 1 });
    expect(answered.body.me.stamina).toBe(1);
    expect(answered.body.boss.hp).toBe(8);
    expect(stores.dungeons.raids.member(raid.id, pupil.userId)?.cardUses?.[hand.id]).toBe(1);
    expect(stores.collection.ofUser(pupil.userId).find((card) => card.id === hand.id)?.activationLevel).toBe(2);
    const removedFromRaid = await request("PUT", `/battle-cards/${authored.body.card.id}`, teacherToken, { ...authored.body.card, scenarios: ["gwent"] });
    expect(removedFromRaid.status).toBe(200);
    expect((await request("GET", `/me/raids/${raid.id}/card/${hand.id}/question`, pupilToken)).body.error).toBe("NOT_IN_SCENARIO");
    expect(stores.collection.ofUser(pupil.userId).find((card) => card.id === hand.id)?.activationLevel).toBe(2);
  });

  it("keeps authored answers visible to staff but redacts them for students", async () => {
    const created = await request("POST", "/battle-cards", teacherToken, {
      ...payload(),
      title: "Outliner Field Guide",
      scenarios: ["gwent"],
      grades: [{
        ...grade(1),
        questionType: "choice2",
        question: {
          prompt: "Which panel lists actors in the open level?",
          options: ["Outliner", "Content Browser"],
          correctIndex: 0,
        },
      }],
    });
    expect(created.status).toBe(201);
    const teacherCards = await request("GET", "/battle-cards", teacherToken);
    const studentCards = await request("GET", "/battle-cards", studentToken);
    const teacherCard = teacherCards.body.cards.find((card: any) => card.id === created.body.card.id);
    const studentCard = studentCards.body.cards.find((card: any) => card.id === created.body.card.id);
    expect(teacherCard.grades[0].question).toMatchObject({ correctIndex: 0 });
    expect(studentCard.grades[0].question).toMatchObject({
      prompt: "Which panel lists actors in the open level?",
      options: ["Outliner", "Content Browser"],
    });
    expect(studentCard.grades[0].question).not.toHaveProperty("correctIndex");
    expect(studentCard.grades[0].question).not.toHaveProperty("answer");
  });
});

describe("battle-card PostgreSQL wiring", () => {
  it("hydrates shared definitions and writes template links and updated covers", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const rows: Record<string, any[]> = {};
    const stored = template();
    const personal = { ...unitCardDrop("student-1", "course-1", "template:template-1", { id: "template:template-1:course-1", title: stored.title }), templateId: stored.id, artSvg: stored.cover };
    rows["battle_card_templates"] = [{ id: stored.id, scope: stored.scope, course_id: null, title: stored.title, created_by_user_id: stored.createdByUserId, archived: 0, version: 1, definition_json: JSON.stringify(stored), created_at: 100, updated_at: 100 }];
    rows["unit_cards"] = [{ user_id: "student-1", unit_id: personal.unitId, id: personal.id, course_id: personal.courseId, title: personal.title, rarity: personal.rarity, mastery: 0, stability: 1, last_reviewed_at: null, art_svg: personal.artSvg, dropped_from: personal.droppedFrom, activation_level: 7, failure_streak: 1, resting_until: null, template_id: stored.id }];
    const q: Q = { async query(sql: string, params: unknown[] = []) { calls.push({ sql, params }); const key = Object.keys(rows).find((name) => sql.includes(name)); return { rows: key ? rows[key]! : [] }; } };
    const stores = makeStores();
    const dir = mkdtempSync(join(process.cwd(), ".tmp-battle-cards-"));
    try {
      writeFileSync(join(dir, "001_test.sql"), "select 1");
      const { writer } = await attachPg(q, stores, dir);
      expect(stores.battleCards.byId(stored.id)?.type).toBe("siege_totem");
      expect(stores.collection.byUnit("student-1", personal.unitId)).toMatchObject({ templateId: stored.id, activationLevel: 7 });
      const updated = { ...stored, title: "Persisted", version: 2, updatedAt: 200 };
      stores.battleCards.put(updated);
      stores.collection.replace("student-1", { ...personal, title: "Persisted", artSvg: "data:image/png;base64,AA==", templateId: stored.id });
      await writer.drain();
      const templateWrite = calls.find((call) => call.sql.startsWith("insert into battle_card_templates"));
      const cardWrite = calls.find((call) => call.sql.startsWith("insert into unit_cards") && call.sql.includes("template_id"));
      expect(templateWrite?.params).toContain("Persisted");
      expect(cardWrite?.params).toContain("data:image/png;base64,AA==");
      expect(cardWrite?.params).toContain(stored.id);
      expect(writer.errors).toBe(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
