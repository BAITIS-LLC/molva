import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { createCourse } from "../src/courses";
import { makeRaid } from "../src/raid";
import { serverIdentity } from "../src/classerver";

const stores = makeStores();
let server: Server;
let base = "";

const request = async (method: string, path: string, token: string, body?: unknown) => {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() as any };
};

beforeAll(async () => {
  server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("two-student team card battle", () => {
  it("runs reserve activation, private five-second rescue, expiry and shared appearance end to end", async () => {
    const admin = register(stores.store, { region: "us", email: "team-admin@example.com", displayName: "Admin", password: "pw-123456", birthYear: 1990 });
    const teacher = register(stores.store, { region: "us", email: "team-teacher@example.com", displayName: "Teacher", password: "pw-123456", birthYear: 1990 });
    stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
    stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
    const adminToken = issueSession(stores.store, admin, "us", stores.schools).token;
    const teacherToken = issueSession(stores.store, teacher, "us", stores.schools).token;
    const courseId = createCourse(stores.courses, teacher.id, { title: "Team geometry", region: "us" }).id;
    const school = (await request("POST", "/schools", adminToken, { name: "Team school", region: "us" })).body.school;
    stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: { schoolId: school.id } });
    const cls = (await request("POST", `/schools/${school.id}/classes`, adminToken, { name: "6A", teacherIds: [teacher.id], courseIds: [courseId] })).body.class;

    const pupil = async (alias: string) => {
      const created = (await request("POST", `/schools/${school.id}/roster`, adminToken, { students: [{ alias, ageBand: 13, classId: cls.id }] })).body.students[0];
      await request("POST", `/schools/${school.id}/consents`, adminToken, { studentId: created.userId, kind: "base", formReceived: true });
      await request("POST", "/auth/activate", "", { code: created.code, password: "pw-123456" });
      const login = await request("POST", "/auth/login", "", { region: "us", email: `st-${created.userId}@school.local`, password: "pw-123456" });
      return { userId: created.userId as string, token: login.body.token as string };
    };
    const asha = await pupil("Asha");
    const ravi = await pupil("Ravi");
    expect((await request("POST", `/schools/${school.id}/classes/${cls.id}/teams`, teacherToken, { name: "Tigers", memberUserIds: [asha.userId, ravi.userId] })).status).toBe(201);

    const raid = makeRaid({ id: "team-card-raid", schoolId: school.id, classId: cls.id, courseId, creatureId: "manticore", title: "Team card raid", opensAt: 0, closesAt: Date.now() + 60_000, createdByUserId: teacher.id, now: Date.now() },
      [{ id: "raid-q", prompt: "2 + 2?", options: ["3", "4"], correct: 1, source: "teacher" }]);
    if ("error" in raid) throw new Error(raid.error);
    stores.dungeons.raids.putRaid(raid);

    const emptyHand = await request("GET", `/me/raids/${raid.id}`, asha.token);
    expect(emptyHand.body.hand).toEqual([]);
    const authored = await request("POST", "/battle-cards", teacherToken, {
      scope: "course", courseId, title: "Щит команды", description: "Общая карта резерва", type: "knowledge", rarity: "rare",
      cover: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 10 10\"><rect width=\"10\" height=\"10\"/></svg>",
      compatibility: { kind: "specialized", actions: ["attack"] }, scenarios: ["raid"], conditions: [],
      parameters: { staminaCost: 0 },
      grades: [{ id: "grade-1", label: "Грейд 1", questionType: "freetext", power: 8, shield: 1, heal: 2, rider: "summon",
        question: { prompt: "Как называется карта, которую делит отряд?", answer: "Щит" } }],
    });
    expect(authored.status).toBe(201);
    const lateCardHand = await request("GET", `/me/raids/${raid.id}`, asha.token);
    expect(lateCardHand.body.hand).toHaveLength(1);
    expect(lateCardHand.body.hand[0].title).toBe("Щит команды");
    expect((await request("GET", `/me/raids/${raid.id}`, asha.token)).status).toBe(200);
    expect((await request("POST", `/me/raids/${raid.id}/role`, asha.token, { role: "sage" })).status).toBe(200);
    expect((await request("POST", `/me/raids/${raid.id}/role`, ravi.token, { role: "sage" })).status).toBe(200);
    const initial = await request("GET", `/me/raids/${raid.id}`, asha.token);
    expect(initial.body.team).toMatchObject({ cohesion: 1, cohesionMax: 5, reserveCost: 1, rescueWindowMs: 5000 });
    expect(initial.body.team.reserve).toHaveLength(2);
    expect(initial.body.team.hero.updatedByName).toBe("Team");
    expect(JSON.stringify(initial.body.team.hero)).not.toContain("updatedByUserId");
    const raviEntry = initial.body.team.reserve.find((entry: any) => !entry.own);
    const ashaEntry = initial.body.team.reserve.find((entry: any) => entry.own);
    expect(raviEntry.ownerName).toBe("Ravi");
    expect((await request("GET", `/me/raids/${raid.id}/reserve/${ashaEntry.entryId}/question`, asha.token)).body.error).toBe("OWN_RESERVE_CARD");

    stores.dungeons.raids.member(raid.id, asha.userId)!.stamina = 1;
    const ownerGradeBefore = stores.collection.ofUser(ravi.userId).find((card) => card.templateId === authored.body.card.id)!;
    const question = await request("GET", `/me/raids/${raid.id}/reserve/${raviEntry.entryId}/question`, asha.token);
    expect(question.status).toBe(200);
    expect(question.body.question).toMatchObject({ level: 1, type: "freetext" });
    expect(JSON.stringify(question.body)).not.toMatch(/answerMac|correctIndexMac/);
    const wrong = await request("POST", `/me/raids/${raid.id}/reserve/${raviEntry.entryId}/answer`, asha.token, { answer: "Неверный ответ" });
    expect(wrong.status).toBe(200);
    expect(wrong.body).toMatchObject({ correct: false, awaitingOwner: true });
    expect(wrong.body.activationWait).toMatchObject({ ownerName: "Ravi" });
    expect(wrong.body.rescue).toBeNull();
    expect(wrong.body.team.cohesion).toBe(0);
    expect(wrong.body.boss.hp).toBe(12);

    const ownerView = await request("GET", `/me/raids/${raid.id}`, ravi.token);
    expect(ownerView.body.rescue).toMatchObject({ id: wrong.body.activationId, actorName: "Asha", level: 1, action: "attack" });
    expect(ownerView.body.rescue.question.prompt).toBe(question.body.question.prompt);
    expect(ownerView.body.rescue.remainingMs).toBeGreaterThan(0);
    expect(ownerView.body.rescue.remainingMs).toBeLessThanOrEqual(5000);
    expect(JSON.stringify(ownerView.body.rescue)).not.toMatch(/answerMac|correctIndexMac/);
    expect((await request("POST", `/me/raids/${raid.id}/rescue/${wrong.body.activationId}/answer`, asha.token, { answer: "Щит" })).status).toBe(403);

    const rescued = await request("POST", `/me/raids/${raid.id}/rescue/${wrong.body.activationId}/answer`, ravi.token, { answer: "Щит" });
    expect(rescued.status).toBe(200);
    expect(rescued.body).toMatchObject({ correct: true, rescued: true, power: 4, rider: null });
    expect(rescued.body.boss.hp).toBe(8); // half of authored power 8, not the next grade
    expect(rescued.body.team.cohesion).toBe(1);
    expect(rescued.body.rescue).toBeNull();
    expect(rescued.body.summons).toEqual([]);
    expect(stores.dungeons.raids.member(raid.id, asha.userId)).toMatchObject({ stamina: 2, shield: false }); // half of heal 2; shield rider suppressed
    const ownerGradeAfter = stores.collection.ofUser(ravi.userId).find((card) => card.id === ownerGradeBefore.id)!;
    expect(ownerGradeAfter).toMatchObject({ activationLevel: 1, mastery: ownerGradeBefore.mastery, failureStreak: ownerGradeBefore.failureStreak });
    expect((await request("GET", `/me/raids/${raid.id}/reserve/${raviEntry.entryId}/question`, asha.token)).body.error).toBe("RESERVE_UNAVAILABLE");
    expect((await request("POST", `/me/raids/${raid.id}/rescue/${wrong.body.activationId}/answer`, ravi.token, { answer: "Щит" })).body.error).toBe("NO_RESCUE");

    const raviHand = await request("GET", `/me/raids/${raid.id}`, ravi.token);
    const ashaReserve = raviHand.body.team.reserve.find((entry: any) => !entry.own);
    expect((await request("GET", `/me/raids/${raid.id}/reserve/${ashaReserve.entryId}/question`, ravi.token)).status).toBe(200);
    const secondWrong = await request("POST", `/me/raids/${raid.id}/reserve/${ashaReserve.entryId}/answer`, ravi.token, { answer: "Неверный ответ" });
    expect(secondWrong.body.awaitingOwner).toBe(true);
    const party = stores.dungeons.raids.partiesOf(raid.id)[0]!;
    party.teamCards!.pending[0]!.expiresAt = Date.now() - 1;
    // Every raid request expires pending rescues before routing, so a late answer finds no open rescue.
    expect((await request("POST", `/me/raids/${raid.id}/rescue/${secondWrong.body.activationId}/answer`, asha.token, { answer: "Щит" })).body.error).toBe("NO_RESCUE");
    const afterExpiry = await request("GET", `/me/raids/${raid.id}`, asha.token);
    expect(afterExpiry.body.rescue).toBeNull();
    expect(afterExpiry.body.activationWait).toBeNull();
    expect(afterExpiry.body.boss.hp).toBe(8);
    expect(afterExpiry.body.team.reserve.every((entry: any) => entry.status === "used")).toBe(true);

    const personalGearBefore = JSON.stringify(stores.heroes.gear.loadout(ravi.userId));
    const heroPayload = {
      name: "Звездная команда",
      look: { body: "slim", hair: "curly", color: "teal", outfit: "robe", item: null, expression: "happy", params: { irisScale: 1.2, lipScale: 1, browTilt: 0, skinTone: 0.5, voicePitch: 1 } },
      gear: { head: "hood:indigo", main: "staff:wood" },
    };
    const saved = await request("PUT", `/me/raids/${raid.id}/team-hero`, asha.token, heroPayload);
    expect(saved.status).toBe(200);
    expect(saved.body.team.hero).toMatchObject({ name: "Звездная команда", updatedByName: "Asha", gear: heroPayload.gear });
    expect(JSON.stringify(saved.body.team.hero)).not.toContain("updatedByUserId");
    const otherStudentView = await request("GET", `/me/raids/${raid.id}`, ravi.token);
    expect(otherStudentView.body.team.hero).toMatchObject({ name: "Звездная команда", updatedByName: "Asha", gear: heroPayload.gear });
    expect(JSON.stringify(stores.heroes.gear.loadout(ravi.userId))).toBe(personalGearBefore);
    expect((await request("PUT", `/me/raids/${raid.id}/team-hero`, asha.token, { ...heroPayload, gear: { main: "personal-sword" } })).body.error).toBe("BAD_TEAM_GEAR");
  });
});
