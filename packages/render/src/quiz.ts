/**
 * Quiz data — resolved like infographics: `[SCREEN quiz <name>]` looks the
 * name up in the `<lesson>.quiz.json` sidecar; a quoted string stays a
 * plain question card (backward-compatible with early drafts).
 */

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizData {
  question: string;
  options: QuizOption[];
  /** id of the correct option. */
  correct: string;
  /** «Разбор» — the explanation shown after the reveal. */
  explanation: string;
}

export type QuizMap = Record<string, QuizData>;

export function resolveQuiz(args: string, map: QuizMap): QuizData | null {
  const trimmed = args.trim();
  const named = map[trimmed];
  if (named) return named;
  const quoted = /^"(.*)"$/.exec(trimmed);
  if (quoted) {
    return { question: quoted[1]!, options: [], correct: "", explanation: "" };
  }
  return null;
}

/** Share of the segment spent on the question before the reveal. */
export const QUIZ_QUESTION_SHARE = 0.55;

export function quizPhase(
  frameInSegment: number,
  durationFrames: number,
): "question" | "reveal" {
  return frameInSegment / durationFrames < QUIZ_QUESTION_SHARE
    ? "question"
    : "reveal";
}
