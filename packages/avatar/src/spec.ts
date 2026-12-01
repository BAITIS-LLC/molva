/**
 * Student avatar (L6): constructor spec + reward cosmetics.
 * Fully synthetic — a stylized character, no real-person likeness.
 * Cosmetic items unlock by progress only (never sold for money, per plan).
 */

export type HairStyle = "short" | "bun" | "mohawk" | "bangs" | "none";
export type Accessory = "none" | "glasses" | "cap" | "star-pin" | "headphones";

export interface AvatarSpec {
  /** Display name shown under the avatar. */
  name: string;
  skin: string; // hex color
  hairColor: string; // hex color
  hairStyle: HairStyle;
  accessory: Accessory;
  /** Torso/badge color. */
  palette: string; // hex color
}

export const DEFAULT_SPEC: AvatarSpec = {
  name: "Learner",
  skin: "#F2C99B",
  hairColor: "#4A2F1B",
  hairStyle: "short",
  accessory: "none",
  palette: "#7A84FF",
};

export interface CosmeticItem {
  id: string;
  label: string;
  kind: "hairStyle" | "accessory" | "palette";
  value: string;
  /** Lessons completed required to unlock (rewards, never purchasable). */
  unlockAt: number;
}

export const COSMETICS: CosmeticItem[] = [
  { id: "hair-short", label: "Short", kind: "hairStyle", value: "short", unlockAt: 0 },
  { id: "hair-bangs", label: "Bangs", kind: "hairStyle", value: "bangs", unlockAt: 0 },
  { id: "hair-bun", label: "Bun", kind: "hairStyle", value: "bun", unlockAt: 2 },
  { id: "hair-mohawk", label: "Mohawk", kind: "hairStyle", value: "mohawk", unlockAt: 5 },
  { id: "acc-glasses", label: "Glasses", kind: "accessory", value: "glasses", unlockAt: 1 },
  { id: "acc-cap", label: "Cap", kind: "accessory", value: "cap", unlockAt: 3 },
  { id: "acc-star", label: "Star pin", kind: "accessory", value: "star-pin", unlockAt: 7 },
  { id: "acc-phones", label: "Headphones", kind: "accessory", value: "headphones", unlockAt: 10 },
  { id: "pal-violet", label: "Violet", kind: "palette", value: "#A78CFF", unlockAt: 0 },
  { id: "pal-green", label: "Green", kind: "palette", value: "#35C89A", unlockAt: 4 },
  { id: "pal-orange", label: "Orange", kind: "palette", value: "#F29A45", unlockAt: 6 },
];

/** Cosmetics available at a given progress level (lessons completed). */
export function unlockedCosmetics(lessonsDone: number): CosmeticItem[] {
  return COSMETICS.filter((c) => c.unlockAt <= lessonsDone);
}

/** Apply a cosmetic to a spec; locked items are rejected (returns null). */
export function applyCosmetic(
  spec: AvatarSpec,
  item: CosmeticItem,
  lessonsDone: number,
): AvatarSpec | null {
  if (item.unlockAt > lessonsDone) return null;
  if (item.kind === "hairStyle") return { ...spec, hairStyle: item.value as HairStyle };
  if (item.kind === "accessory") return { ...spec, accessory: item.value as Accessory };
  return { ...spec, palette: item.value };
}

/** Serialize spec to a stable JSON string (profile save/share). */
export function specToJson(spec: AvatarSpec): string {
  return JSON.stringify(spec);
}
