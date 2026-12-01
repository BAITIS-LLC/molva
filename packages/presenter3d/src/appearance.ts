import type { MaterialSlotCategory, ModelMaterialSlot } from "./character-studio";

/** Five colours a teacher picks before opening the expert material list. */
export const APPEARANCE_PALETTES = {
  skin: ["#f4cbb2", "#e0ac7a", "#c68642", "#8d5524", "#3d2314"],
  hair: ["#2b1d1c", "#4a3728", "#1a1a1a", "#8b3a2f", "#d4a017"],
  eyes: ["#2563eb", "#3d6b4f", "#6b3f2a", "#7c3aed", "#111111"],
  outfit: ["#b83250", "#2a5c45", "#1e3a5f", "#e8b84b", "#6b2d5b"],
  accessory: ["#e8b84b", "#c0c0c0", "#b83250", "#f5f5f5", "#2b1d1c"],
} as const;

export type AppearanceCategory = keyof typeof APPEARANCE_PALETTES;

export interface Appearance {
  skin: string;
  hair: string;
  eyes: string;
  outfit: string;
  accessory: string;
}

/** Same seed always returns the same palette picks. */
export function randomizeAppearance(seed: number): Appearance {
  const pick = (colors: readonly string[], salt: number) =>
    colors[Math.abs(Math.trunc(seed) + salt) % colors.length]!;
  return {
    skin: pick(APPEARANCE_PALETTES.skin, 1),
    hair: pick(APPEARANCE_PALETTES.hair, 3),
    eyes: pick(APPEARANCE_PALETTES.eyes, 5),
    outfit: pick(APPEARANCE_PALETTES.outfit, 7),
    accessory: pick(APPEARANCE_PALETTES.accessory, 11),
  };
}

type Row = [MaterialSlotCategory, string, string, string];

/** The 44 material slots. The first three names are the materials on the bundled VRM. */
const EXPERT_ROWS: Row[] = [
  ["skin", "face", "ace_base", "#f4cbb2"],
  ["skin", "skin", "ace_base", "#f4cbb2"],
  ["skin", "Face_Skin", "Avatar_Face", "#f4cbb2"],
  ["skin", "Body_Skin", "Avatar_Body", "#e8b89a"],
  ["skin", "Neck", "Avatar_Body", "#e8b89a"],
  ["skin", "Ears", "Avatar_Face", "#f0c2a8"],
  ["skin", "Hands", "Avatar_Body", "#e8b89a"],
  ["skin", "Lips", "Avatar_Face", "#c46b6b"],
  ["hair", "Hair_Main", "Avatar_Hair", "#2b1d1c"],
  ["hair", "Bangs", "Avatar_Hair", "#2b1d1c"],
  ["hair", "Plait", "Avatar_Hair", "#3a2422"],
  ["hair", "Bun", "Avatar_Hair", "#2b1d1c"],
  ["hair", "Highlight", "Avatar_Hair", "#6b4a3a"],
  ["hair", "Hair_Shadow", "Avatar_Hair", "#1a1212"],
  ["hair", "Ponytail", "Avatar_Hair", "#2b1d1c"],
  ["hair", "Hair_Pin", "Avatar_Hair", "#e8b84b"],
  ["eyes", "eye_lashes", "ace_base", "#1a1a1a"],
  ["eyes", "Eye_Iris", "Avatar_Eyes", "#2563eb"],
  ["eyes", "Eye_Sclera", "Avatar_Eyes", "#f7f7f7"],
  ["eyes", "Pupil", "Avatar_Eyes", "#111111"],
  ["eyes", "Brow", "Avatar_Face", "#2b1d1c"],
  ["eyes", "Lash_Lower", "Avatar_Eyes", "#1a1a1a"],
  ["outfit_top", "Top_Blouse", "Avatar_Outfit", "#2a5c45"],
  ["outfit_top", "Sari_Drape", "Costume_Sari", "#b83250"],
  ["outfit_top", "Sari_Border", "Costume_Sari", "#e8b84b"],
  ["outfit_top", "Pallu", "Costume_Sari", "#b83250"],
  ["outfit_top", "Undershirt", "Avatar_Outfit", "#f4efe6"],
  ["outfit_top", "Sleeve", "Avatar_Outfit", "#2a5c45"],
  ["outfit_top", "Collar", "Avatar_Outfit", "#1e3a2f"],
  ["outfit_top", "Hem", "Costume_Sari", "#8d2438"],
  ["outfit_top", "Dupatta", "Costume_Sari", "#b83250"],
  ["outfit_top", "Belt", "Avatar_Outfit", "#e8b84b"],
  ["accessory", "Bindi", "Avatar_Face", "#b83250"],
  ["accessory", "Earring", "Avatar_Face", "#e8b84b"],
  ["accessory", "Necklace", "Avatar_Body", "#e8b84b"],
  ["accessory", "Bangle", "Avatar_Body", "#c0c0c0"],
  ["accessory", "Ring", "Avatar_Body", "#e8b84b"],
  ["accessory", "NosePin", "Avatar_Face", "#e8b84b"],
  ["accessory", "Glasses", "Avatar_Face", "#222222"],
  ["accessory", "Ribbon", "Avatar_Hair", "#b83250"],
  ["costume", "Sari_Pleat", "Costume_Sari", "#9a2740"],
  ["costume", "Blouse_Cuff", "Costume_Sari", "#2a5c45"],
  ["costume", "Border_Stripe", "Costume_Sari", "#e8b84b"],
  ["costume", "Pallu_Tip", "Costume_Sari", "#f2d48a"],
];

export const EXPERT_MATERIAL_SLOTS: ModelMaterialSlot[] = EXPERT_ROWS.map(
  ([category, materialName, meshName, colorHex]) => {
    const slotId = `${meshName}::${materialName}`;
    return {
      id: slotId,
      name: materialName,
      slotId,
      meshName,
      materialName,
      category,
      colorHex,
      roughness: 0.55,
      metalness: 0.05,
      visible: true,
      vertexCount: 0,
      isCostume: category === "costume",
    };
  },
);

/** What the browser speaks for the lesson line. The mouth shapes come from the same text. */
export function voicePreviewRequest(text: string, locale: string): { text: string; lang: string } {
  const line = text.trim();
  const base = locale.toLowerCase();
  const lang = base.startsWith("ru") ? "ru-RU" : base.startsWith("hi") ? "hi-IN" : "en-US";
  return { text: line, lang };
}
