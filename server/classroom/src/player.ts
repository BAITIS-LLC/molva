import type { Course, CourseStore } from "./courses";
import type { ProgressStore } from "./progress";

/**
 * C-5 player model: the signed Studio package carries the rendered lesson
 * (video + chapters + quiz). The server exposes a play manifest per lesson:
 * packageUri (client fetches the media bundle), chapters list for the
 * scrubber, quiz descriptor, plus the student's own progress row for resume.
 */

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  /** correct index — NEVER sent to the player client, only used server-side for scoring */
  correct: number;
}
export interface LessonQuiz {
  questions: QuizQuestion[];
  passScore: number; // 0..1 fraction required to pass
}

/** Quiz + chapters descriptors attached to a lesson at publish time (from the Studio manifest). */
export interface PlayerManifest {
  lessonId: string;
  title: string;
  packageUri: string;
  durationSec: number;
  chapters: { title: string; atSec: number }[];
  quiz: { questionCount: number; passScore: number } | null;
  resumeAtSec: number;
  summary?: string;
  gateTask?: string;
  criteria?: string[];
}

/** Public quiz view strips `correct` — client submits answers, server scores. */
export const publicQuiz = (q: LessonQuiz) => ({
  passScore: q.passScore,
  questions: q.questions.map((x) => ({ id: x.id, prompt: x.prompt, options: x.options })),
});

export function scoreQuiz(quiz: LessonQuiz, answers: number[]): { score: number; passed: boolean } {
  const total = quiz.questions.length;
  const right = quiz.questions.filter((q, i) => answers[i] === q.correct).length;
  const score = total === 0 ? 1 : right / total;
  return { score, passed: score >= quiz.passScore };
}

/**
 * Build the play manifest. Requires an active enrollment — a lesson in a
 * published course is only playable by enrolled students.
 */
export function playManifest(
  cs: CourseStore, course: Course, lessonId: string, userId: string, ps: ProgressStore,
  quizByLesson: (lessonId: string) => { quiz: LessonQuiz; chapters: { title: string; atSec: number }[] } | undefined,
): PlayerManifest {
  const e = cs.enrollmentOf(userId, course.id);
  if (!e || e.status === "dropped") throw new Error("NOT_ENROLLED");
  const l = course.lessons.find((x) => x.id === lessonId);
  if (!l) throw new Error("LESSON_NOT_FOUND");
  const ext = quizByLesson(lessonId);
  const p = ps.get(userId, lessonId);
  return {
    lessonId: l.id, title: l.title, packageUri: l.packageUri, durationSec: l.durationSec,
    chapters: ext?.chapters ?? [], quiz: ext ? { questionCount: ext.quiz.questions.length, passScore: ext.quiz.passScore } : null,
    resumeAtSec: p?.positionSec ?? 0,
    ...(l.summary ? { summary: l.summary } : {}),
    ...(l.gateTask ? { gateTask: l.gateTask } : {}),
    ...(l.criteria?.length ? { criteria: l.criteria } : {}),
  };
}

// ---------- V-6 lesson moments ----------
/**
 * V-6 «Плеер»: interactive moments embedded in the lesson video. At `atSec`
 * the video pauses and the student answers (question, keyword-in-time,
 * clicker, creature battle on exams/finals). Rules (Слава 22.10):
 *  - a moment cannot be skipped by seeking: the seek limit is the first
 *    unfinished moment, enforced on the server (position is clamped, the
 *    lesson cannot be marked watched while moments are pending);
 *  - nobody gets stuck: after MAX_ATTEMPTS wrong answers the moment is done
 *    and the right answer is shown (no XP for it);
 *  - no more than one moment per 2–3 minutes — Studio warns (MOMENTS_DENSE),
 *    the server accepts but returns the warning.
 * The correct index never leaves the server.
 */
export type MomentKind = "question" | "keyword" | "clicker" | "creature" | "matching" | "order" | "cloze" | "explorable";

export interface MatchingMechanic {
  type: "matching";
  left: string[];
  right: string[];
  /** Server-only: for each left[i], index into `right` that pairs with it. */
  pairs: number[];
  hint?: string;
}

export interface OrderMechanic {
  type: "order";
  items: string[];
  /** Server-only: item indices in their right sequence, e.g. [2, 0, 1]. */
  solutionOrder: number[];
  hint?: string;
}

export interface ClozeMechanic {
  type: "cloze";
  /** Text/formula with `[___]` placeholder(s). */
  template: string;
  tokens: string[];
  /** Server-only: indices into `tokens` that fill each `[___]` blank in order. */
  blankIndices: number[];
  hint?: string;
}

export interface ExplorableMechanic {
  type: "explorable";
  paramLabel: string;
  outputLabel: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  target: number;
  tolerance?: number;
  curve?: "linear" | "saturation" | "resonance";
  hint?: string;
}

export type MomentMechanic =
  | MatchingMechanic
  | OrderMechanic
  | ClozeMechanic
  | ExplorableMechanic;

export type PublicMomentMechanic =
  | Omit<MatchingMechanic, "pairs">
  | Omit<OrderMechanic, "solutionOrder">
  | (Omit<ClozeMechanic, "blankIndices"> & { blankCount: number })
  | ExplorableMechanic;

export interface LessonMoment {
  id: string;
  atSec: number;
  kind: MomentKind;
  prompt: string;
  options: string[];
  correct: number;          // server-only
  creatureCardId?: string;  // IN-13 bestiary card for kind=creature
  mechanic?: MomentMechanic;
}
export interface MomentAnswer { userId: string; lessonId: string; momentId: string; attempts: number; correct: boolean; doneAt: number | null }

export const MOMENT_KINDS: MomentKind[] = ["question", "keyword", "clicker", "creature", "matching", "order", "cloze", "explorable"];
export const MAX_MOMENTS = 12;
export const MAX_ATTEMPTS = 2;
export const MIN_MOMENT_GAP_SEC = 120;

export function validateMechanic(raw: unknown): MomentMechanic | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, any>;
  const hint = typeof m.hint === "string" && m.hint.trim() ? String(m.hint).slice(0, 240) : undefined;
  if (m.type === "matching") {
    if (!Array.isArray(m.left) || !Array.isArray(m.right) || !Array.isArray(m.pairs)) return null;
    const n = m.left.length;
    if (n < 2 || n > 6 || m.right.length !== n || m.pairs.length !== n) return null;
    const left = m.left.map((s: unknown) => String(s ?? "").trim().slice(0, 120));
    const right = m.right.map((s: unknown) => String(s ?? "").trim().slice(0, 120));
    if (left.some((s: string) => !s) || right.some((s: string) => !s)) return null;
    const pairs = m.pairs.map((p: unknown) => Number(p));
    if (pairs.some((p: number) => !Number.isInteger(p) || p < 0 || p >= n) || new Set(pairs).size !== n) return null;
    return { type: "matching", left, right, pairs, ...(hint ? { hint } : {}) };
  }
  if (m.type === "order") {
    if (!Array.isArray(m.items) || !Array.isArray(m.solutionOrder)) return null;
    const n = m.items.length;
    if (n < 2 || n > 6 || m.solutionOrder.length !== n) return null;
    const items = m.items.map((s: unknown) => String(s ?? "").trim().slice(0, 120));
    if (items.some((s: string) => !s)) return null;
    const solutionOrder = m.solutionOrder.map((idx: unknown) => Number(idx));
    if (solutionOrder.some((idx: number) => !Number.isInteger(idx) || idx < 0 || idx >= n) || new Set(solutionOrder).size !== n) return null;
    return { type: "order", items, solutionOrder, ...(hint ? { hint } : {}) };
  }
  if (m.type === "cloze") {
    if (typeof m.template !== "string" || !Array.isArray(m.tokens) || !Array.isArray(m.blankIndices)) return null;
    const template = m.template.trim().slice(0, 300);
    const blankMatches = template.match(/\[___\]/g) ?? [];
    if (blankMatches.length < 1 || blankMatches.length > 4 || m.blankIndices.length !== blankMatches.length) return null;
    if (m.tokens.length < 2 || m.tokens.length > 8) return null;
    const tokens = m.tokens.map((s: unknown) => String(s ?? "").trim().slice(0, 80));
    if (tokens.some((s: string) => !s)) return null;
    const blankIndices = m.blankIndices.map((idx: unknown) => Number(idx));
    if (blankIndices.some((idx: number) => !Number.isInteger(idx) || idx < 0 || idx >= tokens.length)) return null;
    return { type: "cloze", template, tokens, blankIndices, ...(hint ? { hint } : {}) };
  }
  if (m.type === "explorable") {
    const paramLabel = typeof m.paramLabel === "string" ? m.paramLabel.trim().slice(0, 100) : "";
    const outputLabel = typeof m.outputLabel === "string" ? m.outputLabel.trim().slice(0, 100) : "";
    const min = Number(m.min), max = Number(m.max), step = Number(m.step), initial = Number(m.initial), target = Number(m.target);
    const tolerance = m.tolerance !== undefined ? Number(m.tolerance) : step;
    if (!paramLabel || !outputLabel) return null;
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
    if (!Number.isFinite(step) || step <= 0 || !Number.isFinite(tolerance) || tolerance < 0) return null;
    if (!Number.isFinite(initial) || initial < min || initial > max) return null;
    if (!Number.isFinite(target) || target < min || target > max) return null;
    const curve = m.curve === "saturation" || m.curve === "resonance" ? m.curve : "linear";
    const unit = typeof m.unit === "string" && m.unit.trim() ? m.unit.trim().slice(0, 24) : undefined;
    return { type: "explorable", paramLabel, outputLabel, ...(unit ? { unit } : {}), min, max, step, initial, target, tolerance, curve, ...(hint ? { hint } : {}) };
  }
  return null;
}

/** Validate Studio moments. errors ⇒ reject the package; warnings ⇒ accept, show in Studio. */
export function validateMoments(raw: unknown, durationSec: number): { moments: LessonMoment[]; errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  if (raw === undefined || raw === null) return { moments: [], errors, warnings };
  if (!Array.isArray(raw)) return { moments: [], errors: ["MOMENTS_NOT_ARRAY"], warnings };
  if (raw.length > MAX_MOMENTS) errors.push("MOMENTS_TOO_MANY");
  const seen = new Set<string>();
  const out: LessonMoment[] = [];
  raw.forEach((x: any, i) => {
    const at = Number(x?.atSec);
    const opts = Array.isArray(x?.options) ? x.options.map((o: unknown) => String(o).slice(0, 120)) : [];
    const mech = x?.mechanic !== undefined ? validateMechanic(x.mechanic) : undefined;
    const ok = x && typeof x.id === "string" && x.id && !seen.has(x.id)
      && Number.isFinite(at) && at >= 0 && (durationSec <= 0 || at < durationSec)
      && MOMENT_KINDS.includes(x.kind) && typeof x.prompt === "string" && x.prompt.trim()
      && opts.length >= 2 && opts.length <= 6
      && Number.isInteger(x.correct) && x.correct >= 0 && x.correct < opts.length
      && (x.mechanic === undefined || mech !== null);
    if (!ok) { errors.push(`MOMENT_INVALID:${i}`); return; }
    seen.add(x.id);
    out.push({ id: x.id, atSec: at, kind: x.kind, prompt: String(x.prompt).slice(0, 300), options: opts, correct: x.correct,
      ...(typeof x.creatureCardId === "string" ? { creatureCardId: x.creatureCardId } : {}),
      ...(mech ? { mechanic: mech } : {}) });
  });
  out.sort((a, b) => a.atSec - b.atSec);
  for (let i = 1; i < out.length; i++)
    if (out[i]!.atSec - out[i - 1]!.atSec < MIN_MOMENT_GAP_SEC) { warnings.push("MOMENTS_DENSE"); break; }
  return { moments: out, errors, warnings };
}

export function publicMechanic(m: MomentMechanic): PublicMomentMechanic {
  switch (m.type) {
    case "matching": {
      const { pairs: _p, ...rest } = m;
      return rest;
    }
    case "order": {
      const { solutionOrder: _s, ...rest } = m;
      return rest;
    }
    case "cloze": {
      const { blankIndices, ...rest } = m;
      return { ...rest, blankCount: blankIndices.length };
    }
    case "explorable":
      return m;
  }
}

/** What the client sees: no `correct` and no secret mechanic solutions. */
export const publicMoments = (ms: LessonMoment[]) =>
  ms.map(({ correct: _c, mechanic, ...rest }) => ({
    ...rest,
    ...(mechanic ? { mechanic: publicMechanic(mechanic) } : {}),
  }));

/** Check whether a submitted mechanic answer is well-formed (valid shape/bounds). */
export function isWellFormedMechanicAnswer(mechanic: MomentMechanic, answer: unknown): boolean {
  switch (mechanic.type) {
    case "matching":
      return Array.isArray(answer) && answer.length === mechanic.left.length
        && answer.every((p) => Number.isInteger(Number(p)) && Number(p) >= 0 && Number(p) < mechanic.right.length);
    case "order":
      return Array.isArray(answer) && answer.length === mechanic.items.length
        && answer.every((idx) => Number.isInteger(Number(idx)) && Number(idx) >= 0 && Number(idx) < mechanic.items.length)
        && new Set(answer.map(Number)).size === mechanic.items.length;
    case "cloze":
      return Array.isArray(answer) && answer.length === mechanic.blankIndices.length
        && answer.every((idx) => Number.isInteger(Number(idx)) && Number(idx) >= 0 && Number(idx) < mechanic.tokens.length);
    case "explorable": {
      const v = Number(answer);
      return typeof answer === "number" && Number.isFinite(v) && v >= mechanic.min && v <= mechanic.max;
    }
  }
}

/** Evaluate whether a student's interactive mechanic answer is right. */
export function evaluateMechanicAnswer(mechanic: MomentMechanic, answer: unknown): boolean {
  if (!isWellFormedMechanicAnswer(mechanic, answer)) return false;
  switch (mechanic.type) {
    case "matching":
      return (answer as unknown[]).every((p, i) => Number(p) === mechanic.pairs[i]);
    case "order":
      return (answer as unknown[]).every((idx, i) => Number(idx) === mechanic.solutionOrder[i]);
    case "cloze":
      return (answer as unknown[]).every((idx, i) => Number(idx) === mechanic.blankIndices[i]);
    case "explorable": {
      const v = Number(answer);
      const tol = mechanic.tolerance ?? mechanic.step;
      return Math.abs(v - mechanic.target) <= tol + 1e-9;
    }
  }
}

export function revealOfMechanic(mechanic: MomentMechanic): number[] | number {
  switch (mechanic.type) {
    case "matching": return mechanic.pairs;
    case "order": return mechanic.solutionOrder;
    case "cloze": return mechanic.blankIndices;
    case "explorable": return mechanic.target;
  }
}

/** Seconds the student may seek/play to: the first unfinished moment, else the whole lesson. */
export function seekLimitSec(ms: LessonMoment[], done: Set<string>, durationSec: number): number {
  const next = ms.find((m) => !done.has(m.id));
  return next ? next.atSec : Math.max(durationSec, ms.length ? ms[ms.length - 1]!.atSec : 0);
}

/**
 * Apply one answer. Returns whether it was right, whether the moment is now
 * finished, and (only once finished) the right option so the player can show it.
 */
export function answerMoment(
  prev: MomentAnswer | undefined,
  m: LessonMoment,
  userId: string,
  lessonId: string,
  answer: number,
  now = Date.now(),
  mechanicAnswer?: unknown,
): { next: MomentAnswer; correct: boolean; firstSolve: boolean; reveal: number | null; mechanicReveal?: number[] | number | null } {
  if (prev?.doneAt) {
    return {
      next: prev,
      correct: prev.correct,
      firstSolve: false,
      reveal: m.correct,
      ...(m.mechanic ? { mechanicReveal: revealOfMechanic(m.mechanic) } : {}),
    };
  }
  const correct = mechanicAnswer !== undefined && m.mechanic
    ? evaluateMechanicAnswer(m.mechanic, mechanicAnswer)
    : answer === m.correct;
  const attempts = (prev?.attempts ?? 0) + 1;
  const done = correct || attempts >= MAX_ATTEMPTS;
  const next: MomentAnswer = { userId, lessonId, momentId: m.id, attempts, correct, doneAt: done ? now : null };
  return {
    next,
    correct,
    firstSolve: correct,
    reveal: done ? m.correct : null,
    ...(m.mechanic ? { mechanicReveal: done ? revealOfMechanic(m.mechanic) : null } : {}),
  };
}
