import { describe, expect, it } from "vitest";
import { NO_RAID_PERKS, SKILL_NODES, raidPerks } from "../src/coop-social";

describe("skill tree perks are real effects, not decoration", () => {
  it("no node returns an untouched perk set", () => {
    for (const node of SKILL_NODES) {
      expect(raidPerks([node.id]), `${node.id} has no effect`).not.toEqual(NO_RAID_PERKS);
    }
  });

  it("each node changes the effect its own copy promises", () => {
    const effects: Record<string, (p: ReturnType<typeof raidPerks>) => boolean> = {
      sage_1: (p) => p.firstHint && p.lessonHintBonus === 1,
      sage_2: (p) => p.reviewXpFactor > 1,
      sage_3: (p) => p.startInsight,
      healer_1: (p) => p.weeklyPotion,
      healer_2: (p) => p.sosXpBonus > 0,
      healer_3: (p) => p.squadStreakWard,
      guardian_1: (p) => p.startShield,
      guardian_2: (p) => p.maxStaminaBonus === 1,
      guardian_3: (p) => p.bossDamageFactor < 1,
      scout_1: (p) => p.lessonHalfHalf,
      scout_2: (p) => p.momentXpFactor > 1,
      scout_3: (p) => p.comboDamageBonus > 0,
    };
    for (const node of SKILL_NODES) {
      const check = effects[node.id];
      if (!check) throw new Error(`${node.id} is not covered by this test`);
      expect(check(raidPerks([node.id])), `${node.id} does not do what its copy says`).toBe(true);
    }
  });

  it("a perk softens the boss rather than erasing it", () => {
    const p = raidPerks(["guardian_3"]);
    expect(p.bossDamageFactor).toBeGreaterThanOrEqual(0.5);
    expect(p.bossDamageFactor).toBeLessThanOrEqual(1);
  });

  it("unlocking nothing changes nothing", () => {
    expect(raidPerks([])).toEqual(NO_RAID_PERKS);
  });

  it("a revoked perk stops applying", () => {
    expect(raidPerks(["guardian_2"]).maxStaminaBonus).toBe(1);
    expect(raidPerks([]).maxStaminaBonus).toBe(0);
  });
});
