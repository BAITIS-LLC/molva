/**
 * BC-7 — multi-book topic course (ADR-BC D2 topic-course + D4 share cap):
 * merge units across a topic's books (≥3), report where authors
 * agree/disagree (similar unit titles across books), assemble one course
 * whose structure comes from the merged unit graph — never one book's
 * TOC — and enforce ≤40% of units from any single book.
 */
import { uuid } from "./auth";
import type { BookStore } from "./books";
import type { LearningUnit, UnitStore } from "./bookpipe";
import type { CourseAssembly, AssembledModule, AssembledLesson, AssemblyStore } from "./bookcourse";
import { topoUnits } from "./bookcourse";

// ---------- merge report ----------

export interface TopicMerge {
  topicId: string;
  bookIds: string[];
  units: LearningUnit[];             // merged pool
  shares: Record<string, number>;    // bookId → fraction of merged units
  agreements: { unitA: string; unitB: string; on: string }[];   // similar titles, different books
  disagreements: string[];           // titles unique to one book
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();

/** Merge all units across a topic's books; title-similarity = agreement signal. */
export function mergeTopic(books: BookStore, units: UnitStore, topicId: string): TopicMerge {
  const bs = books.booksOfTopic(topicId);
  if (bs.length === 0) throw new Error("TOPIC_NOT_FOUND");
  const pool: LearningUnit[] = [];
  for (const b of bs) pool.push(...units.unitsOfBook(b.id));
  if (pool.length === 0) throw new Error("NO_UNITS");

  const byBook = new Map<string, LearningUnit[]>();
  for (const u of pool) {
    const arr = byBook.get(u.bookId) ?? [];
    arr.push(u); byBook.set(u.bookId, arr);
  }
  const shares: Record<string, number> = {};
  for (const [b, arr] of byBook) shares[b] = arr.length / pool.length;

  const agreements: TopicMerge["agreements"] = [];
  const seen = new Set<string>();
  const titles = [...byBook.entries()].map(([b, us]) => [b, us.map((u) => norm(u.title))] as const);
  for (const [b, us] of byBook) for (const u of us) {
    const t = norm(u.title);
    for (const [b2, us2] of byBook) {
      if (b2 === b) continue;
      const hit = us2.find((v) => norm(v.title) === t);
      if (hit && !seen.has(`${u.id}|${hit.id}`)) {
        agreements.push({ unitA: u.id, unitB: hit.id, on: u.title });
        seen.add(`${u.id}|${hit.id}`); seen.add(`${hit.id}|${u.id}`);
      }
    }
  }
  const disagreements = pool.filter((u) =>
    ![...byBook.entries()].some(([b, us]) => b !== u.bookId && us.some((v) => norm(v.title) === norm(u.title)))
  ).map((u) => u.title);

  return { topicId, bookIds: bs.map((b) => b.id), units: pool, shares, agreements, disagreements };
}

export const SHARE_MAX = 0.4;

/** Assemble a topic course: merged graph → modules/lessons; cap any book at 40% of units. */
export function assembleTopic(
  books: BookStore, units: UnitStore, store: AssemblyStore,
  topicId: string, title?: string,
): CourseAssembly & { merge: TopicMerge } {
  const t = books.topicById(topicId);
  if (!t) throw new Error("TOPIC_NOT_FOUND");
  const merge = mergeTopic(books, units, topicId);
  if (merge.bookIds.length < 3) throw new Error("TOPIC_NEEDS_3_BOOKS");

  // interleave units across books so no book dominates any contiguous run
  const byBook = merge.bookIds.map((b) => merge.units.filter((u) => u.bookId === b));
  const mixed: LearningUnit[] = [];
  for (let i = 0, max = Math.max(...byBook.map((a) => a.length)); i < max; i++)
    for (const arr of byBook) { const u = arr[i]; if (u) mixed.push(u); }
  const ordered = topoUnits(mixed);

  // share cap: at most SHARE_MAX of the merged pool per book (absolute
  // count — a running-fraction cap deadlocks on balanced topics)
  const cap = Math.max(1, Math.floor(SHARE_MAX * merge.units.length));
  const kept: LearningUnit[] = [];
  const count: Record<string, number> = {};
  for (const u of ordered) {
    if ((count[u.bookId] ?? 0) >= cap) continue;
    count[u.bookId] = (count[u.bookId] ?? 0) + 1;
    kept.push(u);
  }
  const over = merge.bookIds.find((b) => (count[b] ?? 0) / kept.length > SHARE_MAX + 0.001);

  const MODULE_SIZE = 5;
  const modules: AssembledModule[] = [];
  for (let i = 0; i < kept.length; i += MODULE_SIZE)
    modules.push({ id: uuid(), ordinal: modules.length, title: kept[i]!.title,
      unitIds: kept.slice(i, i + MODULE_SIZE).map((u) => u.id) });

  const lessons: AssembledLesson[] = [];
  let i = 0;
  while (i < kept.length) {
    const group: LearningUnit[] = [];
    let mins = 0;
    while (i < kept.length && group.length < 3 && (group.length === 0 || mins + kept[i]!.estMinutes <= 7)) {
      const u = kept[i]!;
      group.push(u); mins += u.estMinutes; i++;
    }
    const mod = modules.find((m) => m.unitIds.includes(group[0]!.id))!;
    lessons.push({
      id: uuid(), moduleId: mod.id, ordinal: lessons.length,
      title: group[0]!.title, unitIds: group.map((u) => u.id),
      durationSec: Math.max(180, mins * 60),
      script: group.flatMap((u) => [
        { presenter: `Today: ${u.objective.toLowerCase()} — ${u.title}.`, screen: u.title },
        { presenter: u.summary, screen: `Key points: ${u.summary.slice(0, 90)}` },
      ]),
    });
  }

  // ADR-BC D4 for multi-book: per source book, order its units as they
  // appear in lesson sequence vs that book's own chapter order; worst
  // similarity wins (interleaving across books doesn't hide mirroring).
  const ordOf = new Map<string, number>(); // unitId → chapter ordinal in its book
  for (const bid of merge.bookIds) {
    const chOrd = new Map(books.chaptersOf(bid).map((c, i) => [c.id, i]));
    for (const u of merge.units.filter((u) => u.bookId === bid)) {
      const chId = (u.sources[0]?.locator ?? "").split(".s")[0] ?? "";
      ordOf.set(u.id, chOrd.get(chId) ?? -1);
    }
  }
  const seq = lessons.flatMap((l) => l.unitIds);
  let worst = 0;
  for (const bid of merge.bookIds) {
    const ords = seq.filter((id) => units.unitById(id)?.bookId === bid)
      .map((id) => ordOf.get(id) ?? -1).filter((n) => n >= 0);
    let conc = 0, disc = 0;
    for (let i = 0; i < ords.length; i++) for (let j = i + 1; j < ords.length; j++)
      (ords[i]! < ords[j]! ? conc++ : ords[i]! > ords[j]! ? disc++ : 0);
    if (conc + disc > 0) worst = Math.max(worst, conc / (conc + disc));
  }

  const a: CourseAssembly & { merge: TopicMerge } = {
    id: uuid(), bookId: merge.bookIds[0]!, ownerUserId: t.ownerUserId,
    title: title ?? `Topic course: ${t.title}`,
    modules, lessons, tocSimilarity: worst,
    status: "draft", createdAt: Date.now(), merge,
  };
  if (over) throw new Error(`SHARE_EXCEEDED:${over}`);
  store.putAssembly(a);
  return a;
}
