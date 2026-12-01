/**
 * BC-4 — course + lesson-script assembly from book units (ADR-BC D3.6):
 * units → topo-order by prerequisites → modules (clusters) → lessons of
 * 1–3 units / 3–7 min → two-column Studio script (presenter | on-screen).
 * Produces a *draft* assembly the author reviews (BC-6 approves/publishes).
 */
import { uuid } from "./auth";
import type { BookStore } from "./books";
import type { LearningUnit, UnitStore } from "./bookpipe";

// ---------- entities ----------

export interface ScriptRow {
  presenter: string;                 // what the presenter says
  screen: string;                    // what is on screen
}

export interface AssembledLesson {
  id: string;
  moduleId: string;
  ordinal: number;
  title: string;
  unitIds: string[];                 // 1–3 units
  durationSec: number;               // 3–7 min target
  script: ScriptRow[];               // draft two-column script
}

export interface AssembledModule {
  id: string;
  ordinal: number;
  title: string;
  unitIds: string[];
}

export interface CourseAssembly {
  id: string;
  bookId: string;
  ownerUserId: string;
  title: string;
  /** IN-1: declared program tags (board/subject/grade…) — copied onto the
   *  published Course so students on that board get the matching path. */
  curriculumTags?: Record<string, string>;
  modules: AssembledModule[];
  lessons: AssembledLesson[];
  tocSimilarity: number;             // 0..1 — ordering vs source chapter order (ADR-BC D4)
  status: "draft" | "published";
  createdAt: number;
}

export interface AssemblyStore {
  putAssembly(a: CourseAssembly): void;
  assemblyById(id: string): CourseAssembly | undefined;
  assembliesOfBook(bookId: string): CourseAssembly[];
}
export function memAssemblyStore(): AssemblyStore {
  const m = new Map<string, CourseAssembly>();
  return {
    putAssembly: (a) => void m.set(a.id, a),
    assemblyById: (id) => m.get(id),
    assembliesOfBook: (b) => [...m.values()].filter((a) => a.bookId === b)
      .sort((x, y) => y.createdAt - x.createdAt),
  };
}

// ---------- assembly ----------

/** Topological order of units by prerequisites (stable; unknown prereq → error). */
export function topoUnits(units: LearningUnit[]): LearningUnit[] {
  const byId = new Map(units.map((u) => [u.id, u]));
  const done = new Set<string>(), out: LearningUnit[] = [];
  const visit = (u: LearningUnit) => {
    if (done.has(u.id)) return;
    for (const p of u.prerequisites) {
      const pu = byId.get(p);
      if (!pu) throw new Error("PREREQ_NOT_FOUND");
      visit(pu);
    }
    done.add(u.id); out.push(u);
  };
  for (const u of units) visit(u);
  return out;
}

/** Kendall-tau-ish similarity between lesson unit order and chapter ordinal order. */
function tocSimilarity(lessons: AssembledLesson[], unitChapterOrd: Map<string, number>): number {
  const seq = lessons.flatMap((l) => l.unitIds).map((u) => unitChapterOrd.get(u) ?? -1).filter((n) => n >= 0);
  if (seq.length < 2) return 0;
  let conc = 0, disc = 0;
  for (let i = 0; i < seq.length; i++) for (let j = i + 1; j < seq.length; j++)
    (seq[i]! < seq[j]! ? conc++ : seq[i]! > seq[j]! ? disc++ : 0);
  return conc + disc === 0 ? 0 : conc / (conc + disc);
}

/** Two-column draft script for a unit: presenter line + screen card text. */
function scriptFor(u: LearningUnit): ScriptRow[] {
  const rows: ScriptRow[] = [
    { presenter: `Today: ${u.objective.toLowerCase()} — ${u.title}.`, screen: `${u.title}` },
    { presenter: u.summary, screen: `Key points: ${u.summary.slice(0, 90)}` },
  ];
  for (const e of u.examples.slice(0, 1))
    rows.push({ presenter: `For example: ${e.text}`, screen: `Example: ${e.text.slice(0, 90)}` });
  for (const m of u.mistakes.slice(0, 1))
    rows.push({ presenter: `Common mistake to avoid: ${m}`, screen: `✗ ${m}` });
  return rows;
}

/** Assemble a book's units into a draft course (module clusters + lesson scripts). */
export function assembleCourse(
  books: BookStore, units: UnitStore, store: AssemblyStore,
  bookId: string, title?: string,
): CourseAssembly {
  const bk = books.bookById(bookId);
  if (!bk) throw new Error("NOT_FOUND");
  const us = topoUnits(units.unitsOfBook(bookId));
  if (us.length === 0) throw new Error("NO_UNITS");

  // chapter ordinal per unit (via first source locator ch.sN → chapter id prefix)
  const chOrd = new Map(books.chaptersOf(bookId).map((c, i) => [c.id, i]));
  const unitChapterOrd = new Map<string, number>();
  for (const u of us) {
    const loc = u.sources[0]?.locator ?? "";
    const chId = loc.split(".s")[0] ?? "";
    unitChapterOrd.set(u.id, chOrd.get(chId) ?? -1);
  }

  const MODULE_SIZE = 5;
  const modules: AssembledModule[] = [];
  for (let i = 0; i < us.length; i += MODULE_SIZE)
    modules.push({
      id: uuid(), ordinal: modules.length, title: us[i]!.title,
      unitIds: us.slice(i, i + MODULE_SIZE).map((u) => u.id),
    });

  const lessons: AssembledLesson[] = [];
  let i = 0;
  while (i < us.length) {
    // group 1–3 units per lesson, target ≤7 min
    const group: LearningUnit[] = [];
    let mins = 0;
    while (i < us.length && group.length < 3 && (group.length === 0 || mins + us[i]!.estMinutes <= 7)) {
      group.push(us[i]!); mins += us[i]!.estMinutes; i++;
    }
    const mod = modules.find((m) => m.unitIds.includes(group[0]!.id))!;
    lessons.push({
      id: uuid(), moduleId: mod.id, ordinal: lessons.length,
      title: group[0]!.title,
      unitIds: group.map((u) => u.id),
      durationSec: Math.max(180, mins * 60),
      script: group.flatMap(scriptFor),
    });
  }

  // V-1 «Оценка курса»: generated scripts satisfy the mandatory gates —
  // lesson 1 opens with a hook (зацепка в первые 15 с) and every lesson
  // closes with a next-step pointer (следующий шаг в конце блока).
  if (lessons[0])
    lessons[0].script.unshift({
      presenter: `What will you be able to do after this course? Let's find out together.`,
      screen: `Quest: ${lessons[0].title}`,
    });
  lessons.forEach((l, idx) => {
    const nextTitle = idx + 1 < lessons.length ? lessons[idx + 1]!.title : "your card set — show it to the class";
    l.script.push({ presenter: `Next: ${nextTitle}.`, screen: `Next up: ${nextTitle}` });
  });

  const a: CourseAssembly = {
    id: uuid(), bookId, ownerUserId: bk.ownerUserId,
    title: title ?? `Course: ${bk.title}`,
    modules, lessons, tocSimilarity: tocSimilarity(lessons, unitChapterOrd),
    status: "draft", createdAt: Date.now(),
  };
  store.putAssembly(a);
  return a;
}
