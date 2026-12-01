/**
 * @saitory/lesson-format — «Урок» format on top of Fountain.
 *
 * LESSON-1: parse a valid Fountain document into LessonDoc (title page
 * metadata, presenter dialogue, tagged [SCREEN]/[BEAT]/[CHAPTER]/[GESTURE]/
 * [AI-DEMO] action-line directives) and run the deterministic checks from
 * ADR-L1 D3.
 */
export * from "./ir";
export * from "./parser";
export * from "./checks";
export * from "./presets";
export * from "./boss-battle";
export * from "./studio-draft";
export * from "./placement";

import type { LessonDoc, LessonFinding } from "./ir";
import { parseLesson } from "./parser";
import { checkLesson } from "./checks";

/** Parse + check in one call: lesson text → doc and all findings. */
export function lintLesson(text: string): { doc: LessonDoc; findings: LessonFinding[] } {
  const { doc, findings } = parseLesson(text);
  return { doc, findings: checkLesson(doc, findings) };
}

export * from "./tower";
