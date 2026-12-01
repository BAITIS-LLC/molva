/**
 * ADR-SKINS §7: a skin never touches what has legal or hiring weight, and every
 * {@term} token in the Russian table comes out as a word in every skin.
 */
import { describe, expect, it } from "vitest";
import { ru } from "@saitory/i18n";
import { SKIN_IDS, SKINS } from "../src/skin";
import { LOCKED_PREFIXES, isLocked } from "../src/skins/locked";

describe("locked lines", () => {
  it("lists what a skin may not change", () => {
    expect(LOCKED_PREFIXES).toContain("classroom.cert.");
    expect(isLocked("classroom.cert.title")).toBe(true);
    expect(isLocked("classroom.raid.victory")).toBe(false);
  });
  for (const id of SKIN_IDS) {
    it(`${id} overrides no locked line`, () => {
      expect(Object.keys(SKINS[id].i18n).filter(isLocked)).toEqual([]);
      expect(Object.entries(SKINS[id].league).filter(([k]) => k.startsWith("e.") || k.startsWith("p.") || k.startsWith("job."))).toEqual([]);
    });
    it(`${id}: locked lines have no skin words in them`, () => {
      const leaky = Object.entries(ru).filter(([k, v]) => isLocked(k) && String(v).includes("{@"));
      expect(leaky).toEqual([]);
    });
  }
});

describe("term tokens", () => {
  const lines = Object.entries(ru).filter(([, v]) => String(v).includes("{@"));
  it("exist in the Russian table", () => expect(lines.length).toBeGreaterThan(20));
  for (const id of SKIN_IDS) {
    it(`${id} fills every token`, () => {
      const left = lines.map(([k, v]) => [k, SKINS[id].terms(String(v))]).filter(([, v]) => v!.includes("{@"));
      expect(left).toEqual([]);
    });
  }
  it("comes out right in each skin", () => {
    expect(SKINS.neutral.terms(ru["classroom.raid.victory"]!)).toBe("Победа! Босс повержен");
    expect(SKINS.signal.terms(ru["classroom.raid.victory"]!)).toBe("Победа! Повелитель Шума повержен");
    expect(SKINS.slavic.terms(ru["classroom.raid.victory"]!)).toBe("Победа! Владыка морока повержен");
    expect(SKINS.slavic.terms(ru["classroom.battle.title"]!)).toBe("Бой класса с владыкой морока");
    expect(SKINS.signal.terms(ru["classroom.raid.combo.chain"]!.replace("{chain}", "2").replace("{bonus}", "1"))).toBe("Цепь знаний ×2: +1 к удару по повелителю Шума");
  });
});
