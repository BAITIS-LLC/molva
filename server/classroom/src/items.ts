// items.ts — V-10/V-11 shared contract: battle items a student EARNS outside
// the battle (homework «подготовка к боссу», V-11) and SPENDS inside it (the
// course boss raid, V-10). Items are study rewards only — never bought, never
// traded, never shown to classmates as a count.
//
// grantItem is idempotent per (user, sourceId): the same homework can never
// mint a second potion. useItem marks one unused item of the kind as spent.

import { uuid } from "./auth";
import { ofUser, type GamifyStore } from "./gamify";

export const ITEM_KINDS = ["potion", "shield", "insight"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const isItemKind = (x: unknown): x is ItemKind => (ITEM_KINDS as readonly string[]).includes(x as string);

/** potion — restores battle stamina; shield — next wrong answer costs nothing;
 *  insight — opens the lesson hint card for the current question (never the answer). */
export interface BattleItem {
  id: string; userId: string; courseId: string; kind: ItemKind;
  sourceId: string;            // e.g. "hw:<assignmentId>" — idempotency key
  grantedAt: number; usedAt: number | null;
}

export function grantItem(gs: GamifyStore, i: { userId: string; courseId: string; kind: ItemKind; sourceId: string }, now = Date.now()): BattleItem | null {
  if (gs.items.some((x) => x.userId === i.userId && x.sourceId === i.sourceId)) return null;
  const it: BattleItem = { id: uuid(), ...i, grantedAt: now, usedAt: null };
  gs.items.push(it);
  return it;
}
export const itemsOf = (gs: GamifyStore, userId: string, courseId: string) =>
  ofUser(gs.items, userId).filter((x) => x.courseId === courseId && x.usedAt === null);
export function useItem(gs: GamifyStore, userId: string, courseId: string, kind: ItemKind, now = Date.now()): BattleItem | null {
  const it = ofUser(gs.items, userId).find((x) => x.courseId === courseId && x.kind === kind && x.usedAt === null);
  if (!it) return null;
  it.usedAt = now;
  return it;
}
