/**
 * IN-1 «Пути под программу» (очередь 9, реш. 247): school boards/programs —
 * CBSE, ICSE, state boards, NIOS. The school declares which programs it
 * offers; the school/teacher assigns each student's program; the course
 * shows its path and tasks under that program (R-5 curriculumTags), and the
 * catalog + publish check account for it.
 *
 * Path rule: a lesson carrying `curriculumTags.board` belongs ONLY to that
 * program; an untagged lesson is common to every program. A student with no
 * assigned program sees the whole path (common + every board-specific).
 * Tasks follow the same rule (they live inside lessons' unit set).
 */

export const BOARDS = [
  "CBSE", "ICSE", "NIOS",
  "STATE_AP", "STATE_AS", "STATE_BR", "STATE_CT", "STATE_DL", "STATE_GJ",
  "STATE_HP", "STATE_JH", "STATE_KA", "STATE_KL", "STATE_MH", "STATE_MP",
  "STATE_OR", "STATE_PB", "STATE_RJ", "STATE_TN", "STATE_TG", "STATE_UP",
  "STATE_UT", "STATE_WB",
] as const;
export type Board = (typeof BOARDS)[number];

export const isBoard = (x: unknown): x is Board =>
  typeof x === "string" && (BOARDS as readonly string[]).includes(x);

export const boardLabel = (b: Board): string =>
  b.startsWith("STATE_") ? `State board ${b.slice(6)}` : b;

/** Lessons on a student's program path. `null`/`undefined` program → all. */
export function programPath<T extends { curriculumTags?: Record<string, string> }>(
  lessons: T[], program: string | null | undefined,
): T[] {
  if (!program) return lessons;
  return lessons.filter((l) => !l.curriculumTags?.board || l.curriculumTags.board === program);
}

/**
 * Sections still on a student's program path (DEBT, muse #105): a section
 * survives only while at least one *visible* lesson sits in it — a section
 * made entirely of foreign-board lessons would leak the other program's
 * structure (its title) even though the lessons themselves are filtered.
 * `null`/`undefined` program → all sections.
 */
export function programSections<
  S extends { id: string },
  L extends { id: string; sectionId?: string; curriculumTags?: Record<string, string> },
>(sections: S[], lessons: L[], program: string | null | undefined): S[] {
  if (!program) return sections;
  const visible = new Set(programPath(lessons, program).map((l) => l.id));
  const keep = new Set(
    lessons.filter((l) => l.sectionId !== undefined && visible.has(l.id)).map((l) => l.sectionId as string),
  );
  return sections.filter((s) => keep.has(s.id));
}

/** A course participates in a program when it declares no board or this one. */
export function courseFitsProgram(c: { curriculumTags?: Record<string, string> }, program: string | null | undefined): boolean {
  if (!program) return true;
  const declared = c.curriculumTags?.board;
  return !declared || declared === program;
}

/**
 * Validate a curriculum-tags map the way a program path needs it: arbitrary
 * string keys stay allowed (R-5), but a `board` value must be a real board
 * and a declared program is a real path — `board` without `subject`+`grade`
 * is an empty label and is rejected.
 */
export function cleanCurriculumTags(raw: unknown): Record<string, string> | { error: string } {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "BAD_TAGS" };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== "string" || v.length > 40) return { error: "BAD_TAG_VALUE" };
    if (k === "board" && !isBoard(v)) return { error: "BAD_BOARD" };
    if (k === "grade" && !/^(?:[1-9]|1[0-2])$/.test(v)) return { error: "BAD_GRADE" };
    out[k] = v;
  }
  // Declaring a program means a real path: board alone is an empty label —
  // the course/assembly must also say which subject and grade it serves.
  if (out.board && (!out.subject || !out.grade)) return { error: "PROGRAM_INCOMPLETE" };
  return out;
}
