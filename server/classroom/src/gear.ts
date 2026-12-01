// gear.ts — V-12 «Мой герой — снаряжение» (docs/design/game/HERO-GEAR.md).
// Gear is earned ONLY by study facts the server already records; there is no
// shop, no trading, no random drop. Granting is lazy and idempotent: on reading
// the profile the server works out what the student has earned and adds what is
// missing (one copy per item). Effects are mostly looks; two capped perks mint
// one battle item a week while worn. Classmates see looks only.

import type { RaidRole } from "./raid";

export const SLOTS = ["head", "armor", "cloak", "main", "off", "ring", "amulet", "bracelet", "earrings"] as const;
export type Slot = (typeof SLOTS)[number];
/** equip positions — two rings */
export const WEAR = ["head", "armor", "cloak", "main", "off", "ring1", "ring2", "amulet", "bracelet", "earrings"] as const;
export type WearSlot = (typeof WEAR)[number];
export const isWear = (x: unknown): x is WearSlot => (WEAR as readonly string[]).includes(x as string);
export const slotOfWear = (w: WearSlot): Slot => (w === "ring1" || w === "ring2" ? "ring" : w);

/** What earned the item — evaluated against server facts only. */
export type Rule =
  | { kind: "starter" }
  | { kind: "prologue" }
  | { kind: "lessons"; n: number }
  | { kind: "courses"; n: number }
  | { kind: "hwWeek"; n: number }          // n homework done inside any 7 days
  | { kind: "hwTotal"; n: number }
  | { kind: "streak"; n: number }          // best daily learning streak
  | { kind: "role"; role: RaidRole; n: number }  // correct support actions in raids
  | { kind: "exam" }
  | { kind: "boss"; creatureId: string | "*" };

export interface GearItem {
  id: string; slot: Slot;
  visual: string;            // "<shape>:<color>" — drawn by HeroFigure; the only thing teammates see
  rule: Rule;
  perk?: "insight_weekly" | "potion_weekly";
  titleKey?: string;         // a title this item grants
}

export const GEAR: GearItem[] = [
  // starter kit — every hero
  { id: "tunic_plain", slot: "armor", visual: "tunic:sand", rule: { kind: "starter" } },
  { id: "staff_wooden", slot: "main", visual: "staff:wood", rule: { kind: "starter" } },
  { id: "headband_cloth", slot: "head", visual: "headband:teal", rule: { kind: "starter" } },
  // the road
  { id: "cloak_traveler", slot: "cloak", visual: "cloak:indigo", rule: { kind: "prologue" } },
  { id: "compass_explorer", slot: "off", visual: "compass:brass", rule: { kind: "lessons", n: 10 } },
  { id: "armor_pathfinder", slot: "armor", visual: "jerkin:teal", rule: { kind: "courses", n: 1 }, titleKey: "pathfinder" },
  { id: "hood_pathfinder", slot: "head", visual: "hood:teal", rule: { kind: "courses", n: 2 } },
  { id: "bracer_pathfinder", slot: "bracelet", visual: "bracer:teal", rule: { kind: "courses", n: 3 } },
  { id: "bracelet_streak", slot: "bracelet", visual: "band:marigold", rule: { kind: "streak", n: 7 }, titleKey: "steady_flame" },
  // homework
  { id: "ring_focus", slot: "ring", visual: "ring:teal", rule: { kind: "hwWeek", n: 5 }, titleKey: "focused" },
  { id: "ring_insight", slot: "ring", visual: "ring:marigold", rule: { kind: "hwTotal", n: 10 }, perk: "insight_weekly" },
  { id: "earrings_steady", slot: "earrings", visual: "studs:marigold", rule: { kind: "hwTotal", n: 20 } },
  // roles in the boss battles (help = study)
  { id: "staff_healer", slot: "main", visual: "staff:leaf", rule: { kind: "role", role: "healer", n: 5 } },
  { id: "shield_guardian", slot: "off", visual: "shield:teal", rule: { kind: "role", role: "guardian", n: 5 } },
  { id: "bow_scout", slot: "main", visual: "bow:wood", rule: { kind: "role", role: "scout", n: 5 } },
  { id: "book_sage", slot: "main", visual: "book:indigo", rule: { kind: "role", role: "sage", n: 5 } },
  { id: "amulet_healer", slot: "amulet", visual: "pendant:leaf", rule: { kind: "role", role: "healer", n: 15 }, perk: "potion_weekly", titleKey: "squad_healer" },
  { id: "cloak_guardian", slot: "cloak", visual: "cloak:teal", rule: { kind: "role", role: "guardian", n: 15 }, titleKey: "squad_guardian" },
  { id: "ring_scout", slot: "ring", visual: "ring:leaf", rule: { kind: "role", role: "scout", n: 15 }, titleKey: "squad_scout" },
  { id: "circlet_sage", slot: "head", visual: "circlet:marigold", rule: { kind: "role", role: "sage", n: 15 }, titleKey: "squad_sage" },
  // exams
  { id: "amulet_victor", slot: "amulet", visual: "pendant:marigold", rule: { kind: "exam" }, titleKey: "exam_victor" },
  // boss sets (each winner of that boss)
  { id: "crest_manticore", slot: "head", visual: "crest:crimson", rule: { kind: "boss", creatureId: "manticore" }, titleKey: "beast_tamer" },
  { id: "lantern_crocotta", slot: "off", visual: "lantern:marigold", rule: { kind: "boss", creatureId: "crocotta" } },
  { id: "cloak_courier", slot: "cloak", visual: "cloak:rust", rule: { kind: "boss", creatureId: "naale-baa" } },
  { id: "vest_yali", slot: "armor", visual: "scale:teal", rule: { kind: "boss", creatureId: "gate-guardian" } },
  { id: "bracelet_goldant", slot: "bracelet", visual: "band:gold", rule: { kind: "boss", creatureId: "gold-ants" } },
  { id: "earrings_mirror", slot: "earrings", visual: "hoops:silver", rule: { kind: "boss", creatureId: "mirror-ghost" } },
  { id: "ring_wisp", slot: "ring", visual: "ring:mint", rule: { kind: "boss", creatureId: "back-feet-ghost" } },
  { id: "cloak_mapmoth", slot: "cloak", visual: "cloak:sand", rule: { kind: "boss", creatureId: "dustmoth" } },
  { id: "amulet_trophy", slot: "amulet", visual: "pendant:crimson", rule: { kind: "boss", creatureId: "*" }, titleKey: "boss_breaker" },
];
export const gearById = (id: unknown) => GEAR.find((g) => g.id === id);
const NAMED_BOSSES = new Set(GEAR.flatMap((g) => (g.rule.kind === "boss" && g.rule.creatureId !== "*" ? [g.rule.creatureId] : [])));

/** Words that must never appear in the catalog (religion / marriage / faith articles / real weapons / revealing). */
export const GEAR_BANNED = ["bindi", "sindoor", "sindur", "mangalsutra", "janeu", "sacred", "thread", "rudraksha", "om", "kara", "kirpan",
  "gun", "pistol", "rifle", "musket", "bullet", "bomb", "dagger", "knife", "bikini", "crop", "temple", "god", "deity"];

export interface OwnedGear { userId: string; itemId: string; reasonKey: string; source: string; grantedAt: number }
export interface Loadout { userId: string; slots: Record<WearSlot, string | null>; title: string | null; supports: Record<RaidRole, number> }
export const emptyLoadout = (userId: string): Loadout => ({
  userId, title: null, supports: { healer: 0, guardian: 0, scout: 0, sage: 0 },
  slots: { head: "headband_cloth", armor: "tunic_plain", cloak: null, main: "staff_wooden", off: null, ring1: null, ring2: null, amulet: null, bracelet: null, earrings: null },
});

export interface GearStore {
  owned(userId: string): OwnedGear[];
  grant(o: OwnedGear): boolean;                 // false = already owned (idempotent)
  loadout(userId: string): Loadout;
  putLoadout(l: Loadout): void;
}
export function memGearStore(): GearStore {
  const own = new Map<string, OwnedGear>(), lo = new Map<string, Loadout>();
  return {
    owned: (u) => [...own.values()].filter((o) => o.userId === u).sort((a, b) => a.grantedAt - b.grantedAt),
    grant: (o) => { const k = `${o.userId}|${o.itemId}`; if (own.has(k)) return false; own.set(k, o); return true; },
    loadout: (u) => lo.get(u) ?? emptyLoadout(u),
    putLoadout: (l) => void lo.set(l.userId, l),
  };
}

/** Facts the server already records — read-only views passed in by the route. */
export interface GearFacts {
  prologueDone: boolean;
  lessonsDone: number;
  coursesDone: number;
  hwDoneTimes: number[];          // when each homework of the student's class was completed
  bestStreak: number;
  examPassed: boolean;
  bossesWon: string[];            // creatureIds of raids the student's party won AND the student took part in
  supports: Record<RaidRole, number>;
}

const DAY = 86400_000;
function maxInWeek(times: number[]): number {
  const t = [...times].sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; i < t.length; i++) { while (t[i]! - t[j]! >= 7 * DAY) j++; best = Math.max(best, i - j + 1); }
  return best;
}

/** Is the rule satisfied? returns the source label (for «за что получена») or null. */
export function earned(item: GearItem, f: GearFacts): string | null {
  const r = item.rule;
  switch (r.kind) {
    case "starter": return "starter";
    case "prologue": return f.prologueDone ? "prologue" : null;
    case "lessons": return f.lessonsDone >= r.n ? `lessons:${r.n}` : null;
    case "courses": return f.coursesDone >= r.n ? `courses:${r.n}` : null;
    case "hwWeek": return maxInWeek(f.hwDoneTimes) >= r.n ? `hwWeek:${r.n}` : null;
    case "hwTotal": return f.hwDoneTimes.length >= r.n ? `hwTotal:${r.n}` : null;
    case "streak": return f.bestStreak >= r.n ? `streak:${r.n}` : null;
    case "role": return (f.supports[r.role] ?? 0) >= r.n ? `role:${r.role}:${r.n}` : null;
    case "exam": return f.examPassed ? "exam" : null;
    case "boss": {
      if (r.creatureId === "*") { const other = f.bossesWon.find((c) => !NAMED_BOSSES.has(c)); return other ? `boss:${other}` : null; }
      return f.bossesWon.includes(r.creatureId) ? `boss:${r.creatureId}` : null;
    }
  }
}

/** Grant everything earned and not yet owned. Returns newly granted ids. */
export function grantEarned(gs: GearStore, userId: string, f: GearFacts, now = Date.now()): string[] {
  const out: string[] = [];
  for (const g of GEAR) {
    const src = earned(g, f);
    if (src && gs.grant({ userId, itemId: g.id, reasonKey: g.rule.kind, source: src, grantedAt: now })) out.push(g.id);
  }
  return out;
}

/** Equip / unequip: own item, matching slot (rings → ring1/ring2). */
export function equip(gs: GearStore, userId: string, wear: unknown, itemId: unknown): Loadout | { error: string; code: 400 | 403 } {
  if (!isWear(wear)) return { error: "BAD_SLOT", code: 400 };
  const l = gs.loadout(userId);
  if (itemId === null) { l.slots = { ...l.slots, [wear]: null }; gs.putLoadout(l); return l; }
  const g = gearById(itemId);
  if (!g) return { error: "BAD_ITEM", code: 400 };
  if (!gs.owned(userId).some((o) => o.itemId === g.id)) return { error: "NOT_OWNED", code: 403 };
  if (g.slot !== slotOfWear(wear)) return { error: "BAD_SLOT", code: 400 };
  const slots = { ...l.slots };
  for (const w of WEAR) if (slots[w] === g.id) slots[w] = null; // the same ring can't sit on both hands
  slots[wear] = g.id;
  l.slots = slots; gs.putLoadout(l);
  return l;
}

export const titlesOf = (gs: GearStore, userId: string): string[] =>
  gs.owned(userId).flatMap((o) => gearById(o.itemId)?.titleKey ?? []);

/** What a teammate may see: looks only — visual ids of worn items, no ids, names, perks. */
export const visualsOf = (l: Loadout): Partial<Record<WearSlot, string>> =>
  Object.fromEntries(WEAR.flatMap((w) => { const g = l.slots[w] ? gearById(l.slots[w]) : undefined; return g ? [[w, g.visual]] : []; }));

/** ISO week label "2026-W43" for weekly perks. */
export function isoWeek(t: number): string {
  const d = new Date(t); d.setUTCHours(0, 0, 0, 0);
  const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day + 3);
  const y = d.getUTCFullYear(); const jan4 = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((d.getTime() - jan4.getTime()) / DAY - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, "0")}`;
}
/** Worn perk items → which battle item they mint this week. */
export const wornPerks = (l: Loadout): { itemId: string; kind: "insight" | "potion" }[] =>
  WEAR.flatMap((w) => { const g = l.slots[w] ? gearById(l.slots[w]) : undefined; return g?.perk ? [{ itemId: g.id, kind: g.perk === "insight_weekly" ? "insight" as const : "potion" as const }] : []; });
