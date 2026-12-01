import { describe, expect, it } from "vitest";
import { activateCard, trophyCard, unitCardDrop, verifyUnitCard, type UnitCard } from "../src/rpg";
import { newMember, planRaidTrophies, recordContribution, FLAWLESS_MIN_ACTIONS, type RaidMember } from "../src/raid";

const member = (userId: string, stats?: RaidMember["stats"], acted = true): RaidMember => ({
  ...newMember("r1", userId, "p1", "2026-11-08"), acted, ...(stats ? { stats } : {}),
});

describe("raid trophies", () => {
  it("trophy cards carry their final rarity and still verify", () => {
    const card = trophyCard("u1", "c1", "raid:r1", { id: "boss:manticore", title: "Manticore" }, { rarity: "epic", mastery: 90 });
    expect(card.rarity).toBe("epic");
    expect(card.mastery).toBe(90);
    expect(card.artSvg).toContain("#aa00ff");
    expect(verifyUnitCard(card)).toBe(true);
    // the old way (spread over a signed drop) does not verify: this is the bug being fixed
    const stale: UnitCard = { ...unitCardDrop("u1", "c1", "raid:r1", { id: "boss:manticore", title: "Manticore" }), rarity: "epic", mastery: 90 };
    expect(verifyUnitCard(stale)).toBe(false);
  });

  it("team trophy goes to everyone who acted; personal ones to standout play", () => {
    const plan = planRaidTrophies([
      member("asha", { damage: 5, supports: 0, misses: 0, actions: 5 }),
      member("ravi", { damage: 1, supports: 3, misses: 1, actions: 5 }),
      member("zoya", { damage: 1, supports: 0, misses: 2, actions: 3 }),
      member("kabir", undefined, false),
    ]);
    expect(plan.team).toEqual(["asha", "ravi", "zoya"]);
    expect(plan.personal).toEqual([
      { userId: "asha", kind: "breaker" },
      { userId: "ravi", kind: "anchor" },
      { userId: "asha", kind: "flawless" },
    ]);
  });

  it("ties share a personal trophy; zero scores and short runs earn none", () => {
    const plan = planRaidTrophies([
      member("a", { damage: 2, supports: 0, misses: 0, actions: FLAWLESS_MIN_ACTIONS - 1 }),
      member("b", { damage: 2, supports: 0, misses: 0, actions: 1 }),
    ]);
    expect(plan.personal).toEqual([{ userId: "a", kind: "breaker" }, { userId: "b", kind: "breaker" }]);
  });

  it("recordContribution accumulates per action", () => {
    const m = member("a");
    recordContribution(m, { damage: 2 });
    recordContribution(m, { support: true });
    recordContribution(m, { miss: true });
    expect(m.stats).toEqual({ damage: 2, supports: 1, misses: 1, actions: 3 });
  });
});

describe("card rarity in battle", () => {
  const card = (rarity: UnitCard["rarity"]): UnitCard => ({
    ...unitCardDrop("u1", "c1", "l1", { id: "u-1", title: "Fractions" }), rarity,
  });

  it("an authored epic card stays epic after a correct activation", () => {
    expect(activateCard(card("epic"), true).rarity).toBe("epic");
  });

  it("when rarity rises, the art is redrawn with the new border", () => {
    let c = card("common");
    for (let i = 0; i < 3; i++) c = activateCard(c, true); // L4 → uncommon
    expect(c.rarity).toBe("uncommon");
    expect(c.artSvg).toContain("#4caf50");
    expect(verifyUnitCard(c)).toBe(true);
  });
});

describe("collection store integrity gate", () => {
  it("flags — never re-signs — a card whose signed fields were patched", async () => {
    const { memCollectionStore } = await import("../src/rpg");
    const store = memCollectionStore();
    const drop = unitCardDrop("u1", "c1", "src", { id: "unit-1", title: "Fractions" });
    const patched: UnitCard = { ...drop, rarity: "rare", title: "Fractions, renamed" };
    expect(verifyUnitCard(patched)).toBe(false);
    store.add("u1", patched);
    const stored = store.byUnit("u1", "unit-1")!;
    // kept for audit, but flagged and still failing verification
    expect(stored.rarity).toBe("rare");
    expect(stored.integrity?.reason).toBe("BAD_SIGNATURE");
    expect(verifyUnitCard(stored)).toBe(false);
    // a later write cannot launder it either
    store.replace("u1", { ...stored, activationLevel: 5 });
    expect(store.byUnit("u1", "unit-1")!.integrity).toBeTruthy();
    expect(verifyUnitCard(store.byUnit("u1", "unit-1")!)).toBe(false);
  });

  it("keeps an authentic card as is and seals only fresh unsigned cards", async () => {
    const { memCollectionStore } = await import("../src/rpg");
    const store = memCollectionStore();
    const drop = unitCardDrop("u2", "c1", "src", { id: "unit-2", title: "Ratios" });
    store.add("u2", drop);
    expect(store.byUnit("u2", "unit-2")!.signature).toBe(drop.signature);
    const { keyId: _k, signature: _s, issuedAt: _i, evidenceHash: _e, evidenceLog: _l, evidenceBase: _b, ...bare } = drop;
    void _k; void _s; void _i; void _e; void _l; void _b;
    store.add("u2", { ...bare, unitId: "unit-3", id: "fresh-3" });
    expect(verifyUnitCard(store.byUnit("u2", "unit-3")!)).toBe(true);
    store.add("u2", { ...bare, unitId: "unit-4", id: "levelled-4", activationLevel: 6, mastery: 50, rarity: "uncommon" });
    expect(store.byUnit("u2", "unit-4")!.integrity?.reason).toBe("UNSIGNED");
  });
});
