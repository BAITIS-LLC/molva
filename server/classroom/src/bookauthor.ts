/**
 * BC-6 — author layer + approval (ADR-BC D3.8, D4):
 * author edits/comments/reorders units & lessons; provenance flips to
 * `author`; nothing publishes without explicit approval — publishCheck
 * re-runs the anti-derivative gate on every publish attempt.
 */
import { uuid } from "./auth";
import type { BookStore } from "./books";
import type { LearningUnit, UnitStore } from "./bookpipe";
import type { AssemblyStore, CourseAssembly } from "./bookcourse";
import type { CourseStore, Course, CourseLesson, CourseSection } from "./courses";
import { evalGates } from "./evaluation";
import { buildGlossary } from "./rpg";
import { cleanCurriculumTags } from "./boards";

// ---------- entities ----------

export interface AuthorNote {
  id: string;
  targetType: "unit" | "lesson" | "module" | "assembly";
  targetId: string;
  text: string;
  byUserId: string;
  at: number;
}

export interface NoteStore {
  putNote(n: AuthorNote): void;
  notesOf(targetId: string): AuthorNote[];
  notesOfUser(userId: string): AuthorNote[];
}
export function memNoteStore(): NoteStore {
  const notes: AuthorNote[] = [];
  return {
    putNote: (n) => void notes.push(n),
    notesOf: (t) => notes.filter((n) => n.targetId === t),
    notesOfUser: (u) => notes.filter((n) => n.byUserId === u),
  };
}

// ---------- author ops ----------

/** Edit a unit's fields; any author touch marks provenance `author`. */
export function editUnit(units: UnitStore, unitId: string, patch: Partial<Pick<LearningUnit,
  "title" | "summary" | "objective" | "mistakes" | "examples" | "level" | "estMinutes" | "related">>): LearningUnit {
  const u = units.unitById(unitId);
  if (!u) throw new Error("NOT_FOUND");
  const next: LearningUnit = { ...u, ...patch, provenance: "author" };
  units.updateUnit(next);
  return next;
}

export function approveUnit(units: UnitStore, unitId: string): LearningUnit {
  const u = units.unitById(unitId);
  if (!u) throw new Error("NOT_FOUND");
  u.status = "approved";
  units.updateUnit(u);
  return u;
}

/** Reorder assembly lessons by explicit id sequence (must be a permutation). */
export function reorderLessons(store: AssemblyStore, assemblyId: string, order: string[]): CourseAssembly {
  const a = store.assemblyById(assemblyId);
  if (!a) throw new Error("NOT_FOUND");
  const ids = new Set(a.lessons.map((l) => l.id));
  if (order.length !== ids.size || !order.every((id) => ids.has(id))) throw new Error("BAD_ORDER");
  const byId = new Map(a.lessons.map((l) => [l.id, l]));
  a.lessons = order.map((id, i) => ({ ...byId.get(id)!, ordinal: i }));
  store.putAssembly(a);
  return a;
}

// ---------- publish gate (ADR-BC D4) ----------

export const TOC_SIM_MAX = 0.8;      // module order must not mirror a source TOC
export const QUOTE_WORDS_MAX = 25;
export const BOOK_SHARE_MAX = 0.4;   // ≤40% of course units from any one book (multi-book)

export function publishCheck(
  books: BookStore, units: UnitStore, a: CourseAssembly,
): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  const bk = books.bookById(a.bookId);
  const us = a.lessons.flatMap((l) => l.unitIds).map((id) => units.unitById(id)).filter(Boolean) as LearningUnit[];
  if (us.length === 0) issues.push("NO_UNITS");
  const unapproved = us.filter((u) => u.status !== "approved").length;
  if (unapproved > 0) issues.push(`UNITS_UNAPPROVED:${unapproved}`);
  // D4: module order must not mirror a source book's TOC — applies to any
  // rights except 'mine' (author may reuse their own structure). For topic
  // assemblies the per-book worst-case similarity is already computed.
  if (a.tocSimilarity > TOC_SIM_MAX && bk && bk.rights !== "mine")
    issues.push("TOC_SIMILAR");
  // IN-1: a declared program must be a real path — board without subject+grade
  // is an empty label (boards.ts cleanCurriculumTags mirrors the rule).
  const tagCheck = cleanCurriculumTags(a.curriculumTags);
  if ("error" in tagCheck) issues.push(`PROGRAM_TAGS:${tagCheck.error}`);
  for (const u of us) for (const e of u.examples) {
    const words = e.text.trim().split(/\s+/).length;
    if (words > QUOTE_WORDS_MAX) issues.push(`QUOTE_TOO_LONG:${u.id}`);
  }
  return { ok: issues.length === 0, issues };
}

/** Author approves + anti-derivative check + V-1 mandatory gates pass → real
 *  Course (published). A gate failure names the failing ids so the Studio can
 *  show what to fix (PLAN.md: пороги блокируют публикацию с объяснением). */
export function publishAssembly(
  books: BookStore, units: UnitStore, assemblies: AssemblyStore, courses: CourseStore,
  assemblyId: string,
): Course {
  const a = assemblies.assemblyById(assemblyId);
  if (!a) throw new Error("NOT_FOUND");
  if (a.status === "published") throw new Error("ALREADY_PUBLISHED");
  const chk = publishCheck(books, units, a);
  if (!chk.ok) throw new Error(`PUBLISH_BLOCKED:${chk.issues.join(",")}`);
  const us = a.lessons.flatMap((l) => l.unitIds).map((id) => units.unitById(id)).filter(Boolean) as LearningUnit[];
  const gates = evalGates(a, us);
  const failed = gates.filter((g) => !g.pass);
  if (failed.length) throw new Error(`EVAL_GATES:${failed.map((g) => g.id).join(",")}`);

  const sections: CourseSection[] = a.modules.map((m) => ({ id: m.id, ordinal: m.ordinal, title: m.title }));
  const lessons: CourseLesson[] = a.lessons.map((l) => ({
    id: l.id, ordinal: l.ordinal, title: l.title, durationSec: l.durationSec,
    packageUri: `bookpipe://${a.bookId}/${l.id}`,
    sectionId: l.moduleId,
  }));
  const c: Course = {
    id: uuid(), ownerUserId: a.ownerUserId, title: a.title,
    description: `Generated from book ${a.bookId}`, locale: "en",
    curriculumTags: { ...(a.curriculumTags ?? {}) }, regionCode: "us" as Course["regionCode"], status: "published",
    lessons, sections,
    // V-1: a term-heavy course ships its built glossary (>3 new terms →
    // glossary present); the gate above verifies defs exist for every term.
    glossary: buildGlossary(us).map((g) => ({ term: g.term, definition: g.def, aliases: g.hi ? [g.hi] : [] })),
    changelog: [], createdAt: Date.now(),
  };
  courses.putCourse(c);
  a.status = "published";
  assemblies.putAssembly(a);
  return c;
}
