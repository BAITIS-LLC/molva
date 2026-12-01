/**
 * lesson-IR — the typed intermediate representation of a «Урок» document.
 *
 * Draft for LESSON-1: produced by the format parser from a valid Fountain
 * document; consumed by the two-column Studio view, the deterministic checks,
 * and later by the Remotion render manifest and the signed lesson package.
 *
 * Timing contract: beats may declare `[BEAT mm:ss]`; when absent, duration is
 * estimated from the says-column word count at ~150 words per minute.
 */

export type ScreenDirectiveKind =
  | "text"
  | "image"
  | "infographic"
  | "demo"
  | "quiz"
  | "presenter";

export interface ScreenDirective {
  kind: ScreenDirectiveKind;
  /** Payload after the kind token, e.g. `"Big idea"` or `scheme sunlight_scatter`. */
  args: string;
  /** 1-based line in the source document. */
  line: number;
}

export type OtherDirectiveKind = "BEAT" | "CHAPTER" | "GESTURE" | "AI-DEMO";

export interface OtherDirective {
  kind: OtherDirectiveKind;
  args: string;
  line: number;
}

export type Directive = ScreenDirective | OtherDirective;

export function isScreenDirective(d: Directive): d is ScreenDirective {
  return !("kind" in d && ["BEAT", "CHAPTER", "GESTURE", "AI-DEMO"].includes(d.kind));
}

/** A directive that changes what is on screen (used by the pacing check). */
export function isVisualDirective(d: Directive): boolean {
  return isScreenDirective(d) || d.kind === "AI-DEMO";
}

export interface Beat {
  /** Beat name in template order (Hook, Why, Concept, Demo, Example, Recap+Quiz). */
  name: string;
  /** 1-based line of the scene heading. */
  line: number;
  /** Says-column dialogue lines for this beat. */
  says: { line: number; text: string }[];
  /** Directives of this beat in document order. */
  directives: Directive[];
}

export interface LessonDoc {
  meta: {
    title?: string;
    objective?: string;
    /** Every Objective line, in order. The linter still requires exactly one. */
    objectives?: string[];
    /** Number of `Objective:` keys on the title page (must be exactly 1). */
    objectiveCount: number;
    lang?: string;
    template?: string;
    presenter?: string;
  };
  beats: Beat[];
}

export type LessonCheckCode =
  | "LESSON_OBJECTIVE_MISSING"
  | "LESSON_OBJECTIVE_COUNT"
  | "LESSON_PACING_GAP"
  | "LESSON_DURATION_RANGE"
  | "LESSON_SILENT_TEST"
  | "LESSON_TEMPLATE_ORDER"
  | "LESSON_SCREEN_SYNTAX"
  | "LESSON_WEIGHT_HEAVY";

export type LessonSeverity = "error" | "warning";

export interface LessonFinding {
  code: LessonCheckCode;
  severity: LessonSeverity;
  message: string;
  /** 1-based source line, when applicable. */
  line?: number;
}
