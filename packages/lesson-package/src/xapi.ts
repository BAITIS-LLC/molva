import type { PackageInput, QuizData } from "./types";

/** xAPI (Tin Can) statement helpers — pure functions, fully testable. */

export interface XapiActor {
  name: string;
  mbox: string; // mailto:...
}

export interface XapiStatement {
  actor: XapiActor;
  verb: { id: string; display: Record<string, string> };
  object: { id: string; definition: { name: Record<string, string>; type?: string } };
  result?: Record<string, unknown>;
  context?: Record<string, unknown>;
  timestamp: string;
}

export const VERBS = {
  attempted: "http://adlnet.gov/expapi/verbs/attempted",
  experienced: "http://adlnet.gov/expapi/verbs/experienced",
  completed: "http://adlnet.gov/expapi/verbs/completed",
  answered: "http://adlnet.gov/expapi/verbs/answered",
  passed: "http://adlnet.gov/expapi/verbs/passed",
} as const;

const ACT = "http://adlnet.gov/expapi/activities/";

/** `ru` → `ru-RU`, `en` → `en-US`. A tag that already has a region is kept. */
export function xapiLanguage(lang: string | undefined): string {
  const raw = (lang ?? "en").trim();
  if (!raw) return "en-US";
  if (raw.includes("-") || raw.includes("_")) {
    const [base, region] = raw.split(/[-_]/);
    return `${(base || "en").toLowerCase()}-${(region || "US").toUpperCase()}`;
  }
  const known: Record<string, string> = { en: "en-US", ru: "ru-RU", hi: "hi-IN", ta: "ta-IN", bn: "bn-IN", mr: "mr-IN" };
  const base = raw.toLowerCase();
  return known[base] ?? `${base}-${base.toUpperCase()}`;
}

function names(input: PackageInput, text: string): Record<string, string> {
  return { [xapiLanguage(input.lang)]: text };
}

function verb(id: string, input: PackageInput): XapiStatement["verb"] {
  const name = id.split("/").pop()!;
  return { id, display: names(input, name) };
}

/** Activity id for the lesson; callers may override the base IRI. */
export function activityId(input: PackageInput, base = "https://example.com/lessons"): string {
  return `${base}/${encodeURIComponent(input.title)}`;
}

export function attemptedStatement(
  actor: XapiActor,
  input: PackageInput,
  at = "2026-01-01T00:00:00Z",
): XapiStatement {
  return {
    actor,
    verb: verb(VERBS.attempted, input),
    object: { id: activityId(input), definition: { name: names(input, input.title), type: `${ACT}lesson` } },
    timestamp: at,
  };
}

export function completedStatement(
  actor: XapiActor,
  input: PackageInput,
  durationSec: number,
  at = "2026-01-01T00:00:00Z",
): XapiStatement {
  return {
    actor,
    verb: verb(VERBS.completed, input),
    object: { id: activityId(input), definition: { name: names(input, input.title), type: `${ACT}lesson` } },
    result: {
      completion: true,
      duration: `PT${Math.round(durationSec)}S`,
    },
    timestamp: at,
  };
}

export function answeredStatement(
  actor: XapiActor,
  input: PackageInput,
  quizName: string,
  quiz: QuizData,
  chosen: string,
  at = "2026-01-01T00:00:00Z",
): XapiStatement {
  const correct = chosen === quiz.correct;
  return {
    actor,
    verb: verb(VERBS.answered, input),
    object: {
      id: `${activityId(input)}/quiz/${encodeURIComponent(quizName)}`,
      definition: { name: names(input, quiz.question), type: `${ACT}cmi.interaction` },
    },
    result: {
      response: chosen,
      success: correct,
      extensions: {
        "https://example.com/ext/quiz": {
          correct: quiz.correct,
          options: quiz.options.map((o) => o.id),
        },
      },
    },
    context: { contextActivities: { parent: [{ id: activityId(input) }] } },
    timestamp: at,
  };
}

export function passedStatement(
  actor: XapiActor,
  input: PackageInput,
  scorePct: number,
  at = "2026-01-01T00:00:00Z",
): XapiStatement {
  return {
    actor,
    verb: verb(VERBS.passed, input),
    object: { id: activityId(input), definition: { name: names(input, input.title), type: `${ACT}lesson` } },
    result: {
      success: scorePct >= 70,
      score: { scaled: scorePct / 100, raw: scorePct, min: 0, max: 100 },
    },
    timestamp: at,
  };
}

/** Full statement set for a finished attempt (used by tests and batch export). */
export function lessonStatements(
  actor: XapiActor,
  input: PackageInput,
  answers: Record<string, string>,
  at = "2026-01-01T00:00:00Z",
): XapiStatement[] {
  const out: XapiStatement[] = [attemptedStatement(actor, input, at)];
  let correct = 0;
  for (const name of input.quizOrder) {
    const q = input.quizzes[name];
    const a = answers[name];
    if (!q || !a) continue;
    if (a === q.correct) correct++;
    out.push(answeredStatement(actor, input, name, q, a, at));
  }
  const durationSec = input.durationFrames / input.fps;
  out.push(completedStatement(actor, input, durationSec, at));
  const total = input.quizOrder.length;
  if (total > 0) out.push(passedStatement(actor, input, Math.round((correct / total) * 100), at));
  return out;
}
