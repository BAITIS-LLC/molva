import { describe, expect, it } from "vitest";
import { defaultTeamHero, validateTeamHero } from "../src/team-hero";

const input = () => ({
  name: "  Звездная команда  ",
  look: {
    body: "slim", hair: "curly", color: "teal", outfit: "robe", item: null, expression: "happy",
    params: { irisScale: 99, lipScale: -4, browTilt: 2, skinTone: -1, voicePitch: 2 },
  },
  gear: { head: "hood:indigo", main: "staff:wood" },
});

describe("shared team hero appearance", () => {
  it("accepts existing presets, clamps visual parameters and uses independent team gear", () => {
    const checked = validateTeamHero(input(), "student-editor", 1234);
    if ("error" in checked) throw new Error(checked.error);
    expect(checked.value.name).toBe("Звездная команда");
    expect(checked.value.look).toMatchObject({ body: "slim", hair: "curly", color: "teal", outfit: "robe", item: null });
    expect(checked.value.look.params).toMatchObject({ irisScale: 1.45, lipScale: 0.7, browTilt: 1, skinTone: 0, voicePitch: 1.2 });
    expect(checked.value.gear).toEqual({ head: "hood:indigo", main: "staff:wood" });
    expect(checked.value.updatedByUserId).toBe("student-editor");
    expect(checked.value.updatedAt).toBe(1234);
    expect(defaultTeamHero().gear).not.toEqual(checked.value.gear);
  });

  it("does not inherit personal equipment and permits an empty team loadout", () => {
    const checked = validateTeamHero({ ...input(), gear: {} }, "student-editor", 1234);
    if ("error" in checked) throw new Error(checked.error);
    expect(checked.value.gear).toEqual({});
  });

  it("rejects empty names, personal items, invalid presets and unapproved team gear", () => {
    expect(validateTeamHero({ ...input(), name: "   " }, "student", 1)).toEqual({ error: "TEAM_HERO_NAME_REQUIRED" });
    expect(validateTeamHero({ ...input(), look: { ...input().look, item: "personal-sword" } }, "student", 1)).toEqual({ error: "BAD_ITEM" });
    expect(validateTeamHero({ ...input(), look: { ...input().look, body: "giant" } }, "student", 1)).toEqual({ error: "BAD_PRESET" });
    expect(validateTeamHero({ ...input(), look: { ...input().look, expression: "unknown" } }, "student", 1)).toEqual({ error: "BAD_EXPRESSION" });
    expect(validateTeamHero({ ...input(), gear: { main: "personal-legendary-sword" } }, "student", 1)).toEqual({ error: "BAD_TEAM_GEAR" });
    expect(validateTeamHero({ ...input(), gear: { head: "hood:crimson" } }, "student", 1)).toEqual({ error: "BAD_TEAM_GEAR" });
  });
});
