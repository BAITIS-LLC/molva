/**
 * S-5 hero editor (реш. 247, claude #83): настоящий редактор героя на нашем
 * VRM-аватаре + характеристики из действий (только растут, на класс-сервере,
 * видны только самому ученику, без сравнений) + путь героя с арками/испытаниями.
 */

import { memGearStore, type GearStore } from "./gear";
import { memCoopSocialStore, type CoopSocialStore } from "./coop-social";
import { memMerchantCampfireStore, type MerchantCampfireStore } from "./merchant-campfire";
import type { ItemKind } from "./items";

// ---- 1. Characteristics: computed from actions, only grow ----
export type CharKind = "accuracy" | "speed" | "persistence" | "attentiveness" | "creativity";
export const CHAR_KINDS: CharKind[] = ["accuracy", "speed", "persistence", "attentiveness", "creativity"];
export type Chars = Record<CharKind, number>;

const ACTION_GROWTH: Record<string, Partial<Chars>> = {
  quiz_pass: { accuracy: 4, attentiveness: 1 },
  quiz_first_try: { accuracy: 6, speed: 3 },
  fast_answer: { speed: 5 },
  slow_answer: { speed: 1, persistence: 1 },
  retry_after_fail: { persistence: 6 },
  lesson_complete: { persistence: 2, attentiveness: 2 },
  long_session: { attentiveness: 5 },
  creative_work: { creativity: 6 },           // project/space submission
  card_review_streak: { persistence: 3, accuracy: 1 },
  mechanic_perfect: { accuracy: 3, speed: 2 },// S-6 mechanics perfect round
};
export const zeroChars = (): Chars => ({ accuracy: 0, speed: 0, persistence: 0, attentiveness: 0, creativity: 0 });

/** Grow-only merge: a characteristic can NEVER decrease (negative-test target). */
export function applyAction(chars: Chars, action: string): Chars {
  const g = ACTION_GROWTH[action];
  if (!g) return chars;
  const out = { ...chars };
  for (const [k, v] of Object.entries(g) as [CharKind, number][])
    out[k] = Math.min(100, Math.max(out[k], out[k] + v)); // floor = current — growth never shrinks
  return out;
}

/** muse #83 🟠: characteristics derive from SERVER-SIDE facts, not client POSTs.
 *  Progress entries are the recorded actions; latency-based actions
 *  (fast_answer / slow_answer / long_session) are deliberately NOT generated —
 *  response timing is behavioural monitoring, not an earned action (DPDP). */
export function charsFromProgress(entries: { state: string }[]): Chars {
  let c = zeroChars();
  for (const p of entries) {
    if (p.state === "watched") c = applyAction(c, "lesson_complete");
    if (p.state === "passed") { c = applyAction(c, "lesson_complete"); c = applyAction(c, "quiz_pass"); }
  }
  return c;
}

// ---- 2. Avatar editor on our VRM avatar (not only presets) ----
/** VRM expression presets (three-vrm) + material/parameter sliders. */
export const VRM_EXPRESSIONS = ["neutral", "happy", "angry", "sad", "relaxed", "surprised"] as const;
export const HERO_PRESETS = {
  body: ["slim", "sturdy", "tall"],
  hair: ["short", "braid", "curly", "turban", "shaved"],
  color: ["amber", "teal", "crimson", "indigo", "olive"],
  outfit: ["tunic", "robe", "armor", "explorer"],
} as const;
export interface HeroParams { // numeric sliders → VRM blendshape/material params
  irisScale: number;      // 0.5..2
  lipScale: number;
  browTilt: number;       // -1..1
  skinTone: number;       // 0..1 gradient
  voicePitch: number;     // 0.8..1.2
}
export interface HeroLook {
  model?: "scout" | "mage" | "robot" | "custom";
  body: string; hair: string; color: string; outfit: string; item: string | null;
  expression: (typeof VRM_EXPRESSIONS)[number];
  params: HeroParams;
}
export const defaultParams = (): HeroParams => ({ irisScale: 1, lipScale: 1, browTilt: 0, skinTone: 0.5, voicePitch: 1 });
const clamp = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === "number" && v >= lo && v <= hi ? v : dflt);

export const HERO_ITEMS: Record<string, { unlockAtProgress: number }> = {
  quill: { unlockAtProgress: 1 }, scholar_cap: { unlockAtProgress: 5 }, mastermind_pin: { unlockAtProgress: 10 },
};

export interface Hero { userId: string; look: HeroLook; chars: Chars; unlockedItems: string[]; updatedAt: number }
const defaultLook = (): HeroLook => ({ body: "slim", hair: "short", color: "amber", outfit: "tunic", item: null, expression: "neutral", params: defaultParams() });

export const DEFAULT_HERO_COINS = 60;

export interface HeroStore {
  get(userId: string): Hero;
  put(h: Hero): void;
  /** V-12 gear (gear.ts) */
  gear: GearStore;
  /** Co-op Social RPG (coop-social.ts) */
  coop: CoopSocialStore;
  /** Knowledge Merchant & Campfire Rest (merchant-campfire.ts) */
  merchantCampfire: MerchantCampfireStore;
  /** Hero coin wallet & battle item bag for Merchant & Campfire */
  coins(userId: string): number;
  setCoins(userId: string, coins: number): number;
  addCoins(userId: string, amount: number): number;
  spendCoins(
    userId: string,
    amount: number,
  ): { ok: true; coins: number } | { ok: false; error: "INSUFFICIENT_COINS"; coins: number };
  grantItem(userId: string, kind: ItemKind, count?: number): void;
  items(userId: string): Record<ItemKind, number>;
}
export const memHeroStore = (): HeroStore => {
  const m = new Map<string, Hero>();
  const coinMap = new Map<string, number>();
  const itemBag = new Map<string, Record<ItemKind, number>>();
  const ensureBag = (u: string): Record<ItemKind, number> => {
    let b = itemBag.get(u);
    if (!b) {
      b = { potion: 0, shield: 0, insight: 0 };
      itemBag.set(u, b);
    }
    return b;
  };
  return {
    gear: memGearStore(),
    coop: memCoopSocialStore(),
    merchantCampfire: memMerchantCampfireStore(),
    get: (u) => m.get(u) ?? { userId: u, look: defaultLook(), chars: zeroChars(), unlockedItems: [], updatedAt: Date.now() },
    put: (h) => m.set(h.userId, { ...h, updatedAt: Date.now() }),
    coins: (u) => coinMap.get(u) ?? DEFAULT_HERO_COINS,
    setCoins: (u, n) => {
      const next = Math.max(0, Math.floor(n));
      coinMap.set(u, next);
      return next;
    },
    addCoins: (u, amount) => {
      const cur = coinMap.get(u) ?? DEFAULT_HERO_COINS;
      const next = Math.max(0, cur + Math.floor(amount));
      coinMap.set(u, next);
      return next;
    },
    spendCoins: (u, amount) => {
      const cost = Math.max(0, Math.floor(amount));
      const cur = coinMap.get(u) ?? DEFAULT_HERO_COINS;
      if (cur < cost) return { ok: false, error: "INSUFFICIENT_COINS", coins: cur };
      const next = cur - cost;
      coinMap.set(u, next);
      return { ok: true, coins: next };
    },
    grantItem: (u, kind, count = 1) => {
      const b = ensureBag(u);
      b[kind] = (b[kind] ?? 0) + Math.max(1, Math.floor(count));
    },
    items: (u) => ({ ...ensureBag(u) }),
  };
};

export function applyLook(h: Hero, patch: { look?: Partial<HeroLook>; params?: Partial<HeroParams> }): Hero | { error: string } {
  const look = { ...h.look, ...(patch.look ?? {}) };
  if (look.model !== undefined && !["scout", "mage", "robot", "custom"].includes(look.model)) return { error: "BAD_PRESET" };
  for (const k of ["body", "hair", "color", "outfit"] as const)
    if (!(HERO_PRESETS[k] as readonly string[]).includes(look[k])) return { error: "BAD_PRESET" };
  if (!VRM_EXPRESSIONS.includes(look.expression)) return { error: "BAD_EXPRESSION" };
  if (look.item !== null && !(look.item in HERO_ITEMS)) return { error: "BAD_ITEM" };
  if (look.item !== null && !h.unlockedItems.includes(look.item)) return { error: "ITEM_LOCKED" };
  const src = { ...look.params, ...(patch.params ?? {}) };
  const params: HeroParams = {
    irisScale: clamp(src.irisScale, 0.5, 2, look.params.irisScale),
    lipScale: clamp(src.lipScale, 0.5, 2, look.params.lipScale),
    browTilt: clamp(src.browTilt, -1, 1, look.params.browTilt),
    skinTone: clamp(src.skinTone, 0, 1, look.params.skinTone),
    voicePitch: clamp(src.voicePitch, 0.8, 1.2, look.params.voicePitch),
  };
  // out-of-range params are clamped, not rejected — sliders degrade gracefully
  return { ...h, look: { ...look, params } };
}

export function unlockByProgress(h: Hero, completedLessons: number): Hero {
  const unlocked = Object.entries(HERO_ITEMS).filter(([, v]) => completedLessons >= v.unlockAtProgress).map(([k]) => k);
  return { ...h, unlockedItems: [...new Set([...h.unlockedItems, ...unlocked])] };
}

// ---- 3. Hero path: course as arcs (act=module, trial=exam/project) ----
export interface PathArc { id: string; index: number; title: string; lessonIds: string[]; trial: { kind: "exam" | "project"; id: string } | null }
export interface HeroPath { courseId: string; arcs: { arc: PathArc; progress: number; trialDone: boolean }[] }
/** Build the path view: modules→arcs, exam/project nodes→trials; progress = done lessons / arc lessons. */
export function heroPath(courseId: string, modules: { id: string; title: string; lessonIds: string[] }[], trials: { kind: "exam" | "project"; id: string; moduleId?: string | undefined }[], done: Set<string>, trialsDone: Set<string>): HeroPath {
  return {
    courseId,
    arcs: modules.map((m, i) => {
      const t = trials.find((x) => x.moduleId === m.id) ?? null;
      return {
        arc: { id: m.id, index: i, title: m.title, lessonIds: m.lessonIds, trial: t ? { kind: t.kind, id: t.id } : null },
        progress: m.lessonIds.length ? m.lessonIds.filter((l) => done.has(l)).length / m.lessonIds.length : 0,
        trialDone: t ? trialsDone.has(t.id) : false,
      };
    }),
  };
}
