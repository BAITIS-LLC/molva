import { FSRS, Rating, createEmptyCard, type Card, type Grade } from "ts-fsrs";
import { uuid } from "./auth";

/** C-6 gamification: XP/levels, streak freeze, quests, FSRS review queue. */

// ---------- XP & levels ----------
export const XP = {
  lesson_watched: 10, quiz_passed: 25, course_complete: 100, quest_done: 50, review_done: 5, moment_ok: 5, boss_down: 40, mistake_resolved: 15,
  // Studio: sharing, critiquing and revising creative work (never the score a work got)
  work_shared: 30, work_revised: 40, critique_given: 15, critique_helpful: 10,
  // Workbench: a "match the target" round that reached the pass mark
  craft_round: 5,
} as const;
/** level(n) thresholds: 0,50,150,300,500,750... quadratic-ish ramp */
export const levelForXp = (xp: number) => {
  let lvl = 0, need = 50;
  while (xp >= need) { xp -= need; lvl += 1; need = 50 + lvl * 50; }
  return { level: lvl, into: xp, toNext: need };
};

// ---------- Streak ----------
export interface Streak { userId: string; current: number; best: number; freezes: number; lastActiveDay: string } // day = YYYY-MM-DD
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const DAY_MS = 86400e3;

/** Touch the streak on activity; consumes a freeze to bridge exactly one missed day. */
export function touchStreak(s: Streak, now = Date.now()): Streak {
  const d = day(now), last = s.lastActiveDay ? day(new Date(s.lastActiveDay).getTime()) : null;
  if (d === last) return s;
  const gap = last ? Math.round((new Date(d).getTime() - new Date(last).getTime()) / DAY_MS) : 1;
  if (gap <= 1) { s.current += 1; }
  else if (gap === 2 && s.freezes > 0) { s.freezes -= 1; s.current += 1; }
  else s.current = 1;
  s.best = Math.max(s.best, s.current);
  s.lastActiveDay = new Date(now).toISOString();
  return s;
}

// ---------- Quests ----------
export interface Quest { id: string; userId: string; kind: "watch_3_lessons" | "pass_2_quizzes" | "review_10_cards"; goal: number; count: number; doneAt: number | null }
export const QUEST_GOALS: Record<Quest["kind"], number> = { watch_3_lessons: 3, pass_2_quizzes: 2, review_10_cards: 10 };

export function bumpQuest(q: Quest, by = 1): { quest: Quest; justDone: boolean } {
  const was = q.doneAt !== null;
  q.count += by;
  if (!was && q.count >= q.goal) q.doneAt = Date.now();
  return { quest: q, justDone: !was && q.doneAt !== null };
}

// ---------- FSRS review queue ----------
export interface ReviewCard { id: string; userId: string; courseId: string; lessonId: string; card: Card }
const fsrs = new FSRS({});

export function newReviewCard(userId: string, courseId: string, lessonId: string): ReviewCard {
  return { id: uuid(), userId, courseId, lessonId, card: createEmptyCard() };
}
/** Grade a card: 1=Again 2=Hard 3=Good 4=Easy. Returns updated card + due date. */
export function review(rc: ReviewCard, grade: Grade, now = new Date()): { card: Card; due: Date } {
  const out = fsrs.next(rc.card, now, grade);
  rc.card = out.card;
  return { card: out.card, due: out.card.due };
}
export function dueCards(cards: ReviewCard[], now = new Date()): ReviewCard[] {
  return cards.filter((c) => c.card.due <= now).sort((a, b) => a.card.due.getTime() - b.card.due.getTime());
}

// ---------- store ----------
export interface GamifyStore {
  /** ref: what the event is about — the course for review_done (V-11 homework counts reviews per course). */
  xpEvents: { id: string; userId: string; kind: string; xp: number; at: number; ref?: string | null }[];
  streaks: Map<string, Streak>;
  quests: Quest[];
  cards: ReviewCard[];
  /** V-10/V-11 battle items (items.ts) */
  items: import("./items").BattleItem[];
}
/** Per-learner view of an append-only array (XP events, review cards, quests, items).
 *  Those arrays hold every learner's rows; filtering them by userId on each request
 *  costs O(all rows) and grows forever. The index is built lazily and catches up with
 *  appended rows; if the array ever shrinks it is rebuilt. Returns a copy. */
const userIdx = new WeakMap<object, { upTo: number; by: Map<string, unknown[]> }>();
export function ofUser<T extends { userId: string }>(arr: T[], userId: string): T[] {
  let ix = userIdx.get(arr);
  if (!ix || arr.length < ix.upTo) { ix = { upTo: 0, by: new Map() }; userIdx.set(arr, ix); }
  for (let i = ix.upTo; i < arr.length; i++) {
    const v = arr[i]!;
    const list = ix.by.get(v.userId) ?? [];
    if (!list.length) ix.by.set(v.userId, list);
    list.push(v);
  }
  ix.upTo = arr.length;
  return ((ix.by.get(userId) ?? []) as T[]).slice();
}

export const memGamifyStore = (): GamifyStore => ({ xpEvents: [], streaks: new Map(), quests: [], cards: [], items: [] });

export function awardXp(gs: GamifyStore, userId: string, kind: keyof typeof XP, ref: string | null = null): number {
  gs.xpEvents.push({ id: uuid(), userId, kind, xp: XP[kind], at: Date.now(), ref });
  return ofUser(gs.xpEvents, userId).reduce((a, e) => a + e.xp, 0);
}

export function streakOf(gs: GamifyStore, userId: string): Streak {
  let s = gs.streaks.get(userId);
  // re-read after set(): in Postgres mode the map stores an observed wrapper and
  // only mutations through that wrapper are written through
  if (!s) { gs.streaks.set(userId, { userId, current: 0, best: 0, freezes: 1, lastActiveDay: "" }); s = gs.streaks.get(userId)!; }
  return s;
}

export { Rating };
