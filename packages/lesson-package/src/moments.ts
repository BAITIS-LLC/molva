/**
 * V-6d «Моменты урока» — Studio side. A lesson script places a moment with a
 * quiz screen directive: `[quiz <name> kind=<question|keyword|clicker|creature> card=<bestiaryCardId>]`
 * (kind defaults to `question`). The render manifest knows when every screen
 * starts, so the moment's second is the start of that screen — the classroom
 * player pauses the video exactly there (server V-6a, `manifest.moments`).
 *
 * Studio rule (Слава 22.10): no more than one moment per 2–3 minutes of
 * video — denser timelines are allowed but warned about. More than 12 moments
 * is an error, exactly as the classroom server rejects it (muse #138).
 */
import type { QuizData } from "./types";

export type MomentKind = "question" | "keyword" | "clicker" | "creature" | "matching" | "order" | "cloze" | "explorable";
export const MOMENT_KINDS: MomentKind[] = ["question", "keyword", "clicker", "creature", "matching", "order", "cloze", "explorable"];
export const MIN_MOMENT_GAP_SEC = 120;
export const MAX_MOMENTS = 12;

export interface MatchingMechanic {
  type: "matching";
  left: string[];
  right: string[];
  /** For each left[i], index into `right` that pairs with it. */
  pairs: number[];
  hint?: string;
}

export interface OrderMechanic {
  type: "order";
  items: string[];
  /** Item indices in their right sequence, e.g. [2, 0, 1]. */
  solutionOrder: number[];
  hint?: string;
}

export interface ClozeMechanic {
  type: "cloze";
  /** Text/formula with `[___]` placeholder(s). */
  template: string;
  tokens: string[];
  /** Indices into `tokens` that fill each `[___]` blank in order. */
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

export interface LessonMomentOut {
  id: string;
  atSec: number;
  kind: MomentKind;
  prompt: string;
  options: string[];
  correct: number;
  creatureCardId?: string;
  mechanic?: MomentMechanic;
}
export interface MomentIssue { code: "QUIZ_MISSING" | "BAD_CORRECT" | "BAD_KIND" | "MOMENTS_DENSE" | "MOMENTS_TOO_MANY" | "QUIZ_REPEATED"; name?: string; atSec?: number; prevAtSec?: number }

interface ManifestLike {
  fps: number;
  durationFrames: number;
  segments: { startFrame: number; screen?: { kind: string; args: string } | null }[];
  quizzes?: Record<string, QuizData>;
}

/** Parse `name kind=x card=y` (quotes around the name allowed). */
export function parseMomentArgs(args: string): { name: string; kind: string; card?: string } {
  const parts = args.trim().split(/\s+/);
  const name = (parts.shift() ?? "").replace(/^"|"$/g, "");
  const kv = Object.fromEntries(parts.map((p) => p.split("=")).filter((x) => x.length === 2) as [string, string][]);
  return { name, kind: kv.kind ?? "question", ...(kv.card ? { card: kv.card } : {}) };
}

/** Build the classroom `moments` from a render manifest; errors block upload, warnings are shown in Studio. */
export function momentsFromManifest(m: ManifestLike): { moments: LessonMomentOut[]; errors: MomentIssue[]; warnings: MomentIssue[] } {
  const moments: LessonMomentOut[] = [], errors: MomentIssue[] = [], warnings: MomentIssue[] = [];
  const uses = new Map<string, number>();
  const usedIds = new Set<string>();
  for (const s of m.segments) {
    if (s.screen?.kind !== "quiz") continue;
    const a = parseMomentArgs(s.screen.args);
    const atSec = Math.round((s.startFrame / m.fps) * 10) / 10;
    const q = m.quizzes?.[a.name];
    if (!q) { errors.push({ code: "QUIZ_MISSING", name: a.name, atSec }); continue; }
    if (!(MOMENT_KINDS as string[]).includes(a.kind)) { errors.push({ code: "BAD_KIND", name: a.name, atSec }); continue; }
    const correct = q.options.findIndex((o) => o.id === q.correct);
    if (correct < 0) { errors.push({ code: "BAD_CORRECT", name: a.name, atSec }); continue; }
    // the same quiz placed in two beats (a reprise) must not produce two moments with one id —
    // the classroom rejects the whole upload on a duplicate id; the repeat gets "<name>~2", "~3"…
    const prevUses = uses.get(a.name) ?? 0;
    let n = prevUses + 1;
    let id = n > 1 ? `${a.name}~${n}` : a.name;
    while (usedIds.has(id)) { n++; id = `${a.name}~${n}`; }
    uses.set(a.name, n);
    usedIds.add(id);
    if (prevUses > 0) warnings.push({ code: "QUIZ_REPEATED", name: a.name, atSec });
    moments.push({ id, atSec, kind: a.kind as MomentKind, prompt: q.question, options: q.options.map((o) => o.text), correct,
      ...(a.card ? { creatureCardId: a.card } : {}),
      ...(q.mechanic ? { mechanic: q.mechanic } : {}) });
  }
  moments.sort((x, y) => x.atSec - y.atSec);
  for (let i = 1; i < moments.length; i++)
    if (moments[i]!.atSec - moments[i - 1]!.atSec < MIN_MOMENT_GAP_SEC)
      warnings.push({ code: "MOMENTS_DENSE", name: moments[i]!.id, atSec: moments[i]!.atSec, prevAtSec: moments[i - 1]!.atSec });
  if (moments.length > MAX_MOMENTS) errors.push({ code: "MOMENTS_TOO_MANY" });
  return { moments, errors, warnings };
}

/** Check whether a student's interactive mechanic answer satisfies the mechanic solution. */
export function evaluateMechanicAnswer(mechanic: MomentMechanic, answer: unknown): boolean {
  switch (mechanic.type) {
    case "matching":
      return Array.isArray(answer) && answer.length === mechanic.pairs.length
        && mechanic.pairs.every((p, i) => Number(answer[i]) === p);
    case "order":
      return Array.isArray(answer) && answer.length === mechanic.solutionOrder.length
        && mechanic.solutionOrder.every((idx, i) => Number(answer[i]) === idx);
    case "cloze":
      return Array.isArray(answer) && answer.length === mechanic.blankIndices.length
        && mechanic.blankIndices.every((bIdx, i) => Number(answer[i]) === bIdx);
    case "explorable": {
      const v = Number(answer);
      const tol = mechanic.tolerance ?? mechanic.step;
      return typeof answer === "number" && Number.isFinite(v) && Math.abs(v - mechanic.target) <= tol + 1e-9;
    }
  }
}
