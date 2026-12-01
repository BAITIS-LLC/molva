import { HERO_PRESETS, VRM_EXPRESSIONS, defaultParams, type HeroLook, type HeroParams } from "./hero";

export type TeamHeroGear = Partial<Record<"head" | "armor" | "cloak" | "main" | "off", string>>;

export interface TeamHeroAppearance {
  name: string;
  look: HeroLook;
  gear: TeamHeroGear;
  updatedByUserId: string;
  updatedAt: number;
}

export const TEAM_HERO_GEAR_OPTIONS: Record<keyof TeamHeroGear, string[]> = {
  head: ["headband:teal", "hood:indigo", "circlet:gold", "crest:crimson"],
  armor: ["tunic:teal", "jerkin:wood", "scale:silver"],
  cloak: ["cloak:indigo", "cloak:crimson"],
  main: ["staff:wood", "bow:wood", "book:indigo", "lantern:brass"],
  off: ["shield:teal", "compass:brass"],
};

export function defaultTeamHero(): TeamHeroAppearance {
  return {
    name: "Shared hero",
    look: {
      body: "sturdy", hair: "short", color: "indigo", outfit: "armor", item: null, expression: "happy",
      params: defaultParams(),
    },
    gear: { armor: "scale:silver", main: "staff:wood", off: "shield:teal" },
    updatedByUserId: "system",
    updatedAt: 0,
  };
}

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export type TeamHeroValidation = { value: TeamHeroAppearance } | { error: string };

/** Team appearance is cosmetic, uses existing approved presets and never reads a student's unlocked items. */
export function validateTeamHero(input: Record<string, unknown>, userId: string, now: number): TeamHeroValidation {
  const base = defaultTeamHero();
  const rawLook = (input.look && typeof input.look === "object" ? input.look : {}) as Record<string, unknown>;
  const look = { ...base.look, ...rawLook } as HeroLook;
  for (const key of ["body", "hair", "color", "outfit"] as const) {
    if (!(HERO_PRESETS[key] as readonly string[]).includes(look[key])) return { error: "BAD_PRESET" };
  }
  if (!VRM_EXPRESSIONS.includes(look.expression)) return { error: "BAD_EXPRESSION" };
  if (look.item !== null) return { error: "BAD_ITEM" };
  const rawParams = { ...base.look.params, ...((rawLook.params && typeof rawLook.params === "object" ? rawLook.params : {}) as Record<string, unknown>) };
  const params: HeroParams = {
    irisScale: clamp(rawParams.irisScale, 0.75, 1.45, base.look.params.irisScale),
    lipScale: clamp(rawParams.lipScale, 0.7, 1.5, base.look.params.lipScale),
    browTilt: clamp(rawParams.browTilt, -1, 1, base.look.params.browTilt),
    skinTone: clamp(rawParams.skinTone, 0, 1, base.look.params.skinTone),
    voicePitch: clamp(rawParams.voicePitch, 0.8, 1.2, base.look.params.voicePitch),
  };
  const rawGear = (input.gear && typeof input.gear === "object" ? input.gear : {}) as Record<string, unknown>;
  const gear: TeamHeroGear = {};
  for (const slot of Object.keys(TEAM_HERO_GEAR_OPTIONS) as (keyof TeamHeroGear)[]) {
    const visual = rawGear[slot];
    if (visual === null || visual === undefined || visual === "") continue;
    if (typeof visual !== "string" || !TEAM_HERO_GEAR_OPTIONS[slot].includes(visual)) return { error: "BAD_TEAM_GEAR" };
    gear[slot] = visual;
  }
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 40) : base.name;
  if (!name) return { error: "TEAM_HERO_NAME_REQUIRED" };
  return { value: { name, look: { ...look, params }, gear, updatedByUserId: userId, updatedAt: now } };
}
