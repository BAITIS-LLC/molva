import { describe, expect, it } from "vitest";
import {
  APPEARANCE_PALETTES,
  EXPERT_MATERIAL_SLOTS,
  randomizeAppearance,
  voicePreviewRequest,
} from "../src/appearance";

describe("appearance", () => {
  it("keeps 44 unique expert slots and five palettes", () => {
    expect(EXPERT_MATERIAL_SLOTS).toHaveLength(44);
    expect(new Set(EXPERT_MATERIAL_SLOTS.map((s) => s.slotId)).size).toBe(44);
    expect(EXPERT_MATERIAL_SLOTS.map((s) => s.materialName)).toEqual(
      expect.arrayContaining(["face", "skin", "eye_lashes"]),
    );
    expect(Object.keys(APPEARANCE_PALETTES)).toEqual(["skin", "hair", "eyes", "outfit", "accessory"]);
  });

  it("picks the same colours for the same seed", () => {
    expect(randomizeAppearance(4)).toEqual(randomizeAppearance(4));
    expect(APPEARANCE_PALETTES.outfit).toContain(randomizeAppearance(4).outfit);
  });

  it("chooses a speech language from the locale", () => {
    expect(voicePreviewRequest("  Здравствуйте ", "ru")).toEqual({ text: "Здравствуйте", lang: "ru-RU" });
    expect(voicePreviewRequest("Hello", "en-US").lang).toBe("en-US");
  });
});
