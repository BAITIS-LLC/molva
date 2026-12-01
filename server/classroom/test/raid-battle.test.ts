import { describe, expect, it } from "vitest";
import {
  BOSS_ATTACK_EVERY, MAX_STAMINA, SOLO_HP, ZONE_DAMAGE_MULTIPLIER, ZONE_HP,
  applyAnswer, bossAttackDue, bossTarget, cardDamageForLevel, makeRaid, makeZones, newMember,
  type Raid, type RaidMember, type RaidParty,
} from "../src/raid";

const raid = (): Raid => {
  const r = makeRaid(
    { id: "r1", schoolId: "s", classId: "c", courseId: "course", creatureId: "manticore", title: "Boss", opensAt: 0, closesAt: Date.now() + 60_000, createdByUserId: "t", now: Date.now() },
    [
      { id: "q1", prompt: "Zone question?", options: ["a", "b", "c"], correct: 1, lessonOrdinal: 1, lessonId: "l1", source: "quiz" },
      { id: "q2", prompt: "Plain question?", options: ["a", "b", "c"], correct: 0, hard: true, lessonOrdinal: 2, lessonId: "l2", source: "quiz" },
    ],
  );
  if ("error" in r) throw new Error(r.error);
  return r;
};

const party = (over: Partial<RaidParty> = {}): RaidParty => ({
  raidId: "r1", partyKey: "solo:u1", hpMax: SOLO_HP, hp: SOLO_HP, wonAt: null, rewardedUserIds: [], ...over,
});

const member = (over: Partial<RaidMember> = {}): RaidMember => ({ ...newMember("r1", "u1", "solo:u1", "2026-11-08"), ...over });

const right = (r: Raid, qid: string) => qid === "q1" ? 1 : 0;

describe("card damage beats a plain attack", () => {
  it("grows with the activation level and is always at least 2", () => {
    expect(cardDamageForLevel(1)).toBe(2);
    expect(cardDamageForLevel(3)).toBe(2);
    expect(cardDamageForLevel(4)).toBe(3);
    expect(cardDamageForLevel(6)).toBe(3);
    expect(cardDamageForLevel(7)).toBe(4);
    expect(cardDamageForLevel(9)).toBe(4);
    expect(cardDamageForLevel(10)).toBe(5);
    for (let lvl = 1; lvl <= 10; lvl++) expect(cardDamageForLevel(lvl)).toBeGreaterThan(1);
  });
});

describe("weak points", () => {
  it("are built from the course's own lessons, never from invented text", () => {
    const p = party();
    const zones = makeZones(raid(), p, [{ lessonId: "l1", title: "Fractions" }, { lessonId: "l2", title: "Decimals" }, { lessonId: "l3", title: "Ratios" }]);
    expect(zones).toHaveLength(2);
    const titles = zones.map((z) => z.title);
    expect(new Set(titles).size).toBe(2);
    expect(titles.every((t) => ["Fractions", "Decimals", "Ratios"].includes(t))).toBe(true);
    expect(zones.every((z) => z.hits === 0 && z.hp === ZONE_HP)).toBe(true);
  });

  it("is deterministic per raid and party, so every member sees the same body", () => {
    const topics = [{ lessonId: "l1", title: "A" }, { lessonId: "l2", title: "B" }, { lessonId: "l3", title: "C" }, { lessonId: "l4", title: "D" }];
    const a = makeZones(raid(), party(), topics);
    const b = makeZones(raid(), party(), topics);
    expect(b).toEqual(a);
  });

  it("gives a full team one more weak point than a solo player", () => {
    const solo = makeZones(raid(), party(), [{ lessonId: "l1", title: "A" }, { lessonId: "l2", title: "B" }, { lessonId: "l3", title: "C" }]);
    const team = makeZones(raid(), party({ partyKey: "team1", hpMax: 18 }), [{ lessonId: "l1", title: "A" }, { lessonId: "l2", title: "B" }, { lessonId: "l3", title: "C" }]);
    expect(solo).toHaveLength(2);
    expect(team).toHaveLength(3);
  });

  it("pays double damage on a hit into a zone and breaks it after enough hits", () => {
    const r = raid();
    const zones = makeZones(r, party(), [{ lessonId: "l1", title: "Fractions" }]);
    const p = party({ zones });
    const m = member({ open: { qid: "q1", action: "attack", target: null, hidden: null, hintLessonId: null, at: 0, zoneId: zones[0]!.id } });
    const first = applyAnswer(r, p, m, null, r.questions[0]!, right(r, "q1"), 0);
    expect(first.correct).toBe(true);
    expect(first.damage).toBe(ZONE_DAMAGE_MULTIPLIER);
    expect(first.zoneBroken).toBe(false);
    expect(first.zoneHits).toBe(1);

    // the same question answered again into the same zone breaks it
    const m2 = member({ open: { qid: "q1", action: "attack", target: null, hidden: null, hintLessonId: null, at: 0, zoneId: zones[0]!.id } });
    const second = applyAnswer(r, p, m2, null, r.questions[0]!, right(r, "q1"), 0);
    expect(second.zoneBroken).toBe(true);
    expect(p.zones![0]!.hits).toBe(ZONE_HP);
  });

  it("leaves a plain attack at its own weak damage", () => {
    const r = raid();
    const p = party({ zones: makeZones(r, party(), [{ lessonId: "l1", title: "Fractions" }]) });
    const m = member({ open: { qid: "q2", action: "attack", target: null, hidden: null, hintLessonId: null, at: 0, zoneId: null } });
    const out = applyAnswer(r, p, m, null, r.questions[1]!, right(r, "q2"), 0);
    expect(out.damage).toBe(2); // hard question, no zone
    expect(out.zoneId).toBeUndefined();
  });

  it("does not let an attack land on a zone that is already broken", () => {
    const r = raid();
    const zones = makeZones(r, party(), [{ lessonId: "l1", title: "Fractions" }]);
    zones[0]!.hits = ZONE_HP;
    const p = party({ zones });
    const m = member({ open: { qid: "q1", action: "attack", target: null, hidden: null, hintLessonId: null, at: 0, zoneId: zones[0]!.id } });
    const out = applyAnswer(r, p, m, null, r.questions[0]!, right(r, "q1"), 0);
    expect(out.zoneId).toBeUndefined();
    expect(out.damage).toBe(1);
  });
});

describe("the boss attacks back", () => {
  it("comes round every few party actions", () => {
    expect(bossAttackDue(party({ actions: 0 }))).toBe(false);
    for (let n = 1; n <= BOSS_ATTACK_EVERY * 2; n++) {
      expect(bossAttackDue(party({ actions: n }))).toBe(n % BOSS_ATTACK_EVERY === 0);
    }
    expect(bossAttackDue(party({ actions: BOSS_ATTACK_EVERY, wonAt: 1 }))).toBe(false);
  });

  it("turns to a member who has acted, preferring the one who has repelled it least", () => {
    const a = member({ userId: "a", acted: true, bossRepelled: 2 });
    const b = member({ userId: "b", acted: true, bossRepelled: 0 });
    const idle = member({ userId: "c", acted: false });
    expect(bossTarget([a, b, idle])?.userId).toBe("b");
    expect(bossTarget([idle])).toBeNull();
  });

  it("costs a heart on a wrong answer and repels cleanly on a right one", () => {
    const r = raid();
    const wrong = member({ open: { qid: "q1", action: "boss", target: null, hidden: null, hintLessonId: null, at: 0 }, bossDue: true, stamina: MAX_STAMINA });
    const out = applyAnswer(r, party(), wrong, null, r.questions[0]!, 0, 0);
    expect(out.bossAttack).toBe(true);
    expect(out.staminaLost).toBe(true);
    expect(wrong.stamina).toBe(MAX_STAMINA - 1);
    expect(wrong.bossDue).toBe(false);

    const rightOne = member({ open: { qid: "q1", action: "boss", target: null, hidden: null, hintLessonId: null, at: 0 }, bossDue: true, stamina: MAX_STAMINA });
    const good = applyAnswer(r, party(), rightOne, null, r.questions[0]!, 1, 0);
    expect(good.bossRepelled).toBe(true);
    expect(rightOne.stamina).toBe(MAX_STAMINA);
  });

  it("a shield absorbs the boss's attack instead of a heart", () => {
    const r = raid();
    const shielded = member({ open: { qid: "q1", action: "boss", target: null, hidden: null, hintLessonId: null, at: 0 }, bossDue: true, shield: true });
    const out = applyAnswer(r, party(), shielded, null, r.questions[0]!, 0, 0);
    expect(out.shieldUsed).toBe(true);
    expect(out.staminaLost).toBe(false);
    expect(shielded.stamina).toBe(MAX_STAMINA);
    expect(shielded.shield).toBe(false);
  });

  it("does not count as damage dealt or as a zone hit", () => {
    const r = raid();
    const zones = makeZones(r, party(), [{ lessonId: "l1", title: "Fractions" }]);
    const p = party({ zones });
    const m = member({ open: { qid: "q1", action: "boss", target: null, hidden: null, hintLessonId: null, at: 0, zoneId: zones[0]!.id }, bossDue: true });
    const out = applyAnswer(r, p, m, null, r.questions[0]!, 1, 0);
    expect(out.damage).toBe(0);
    expect(p.zones![0]!.hits).toBe(0);
    expect(p.hp).toBe(SOLO_HP);
  });
});
