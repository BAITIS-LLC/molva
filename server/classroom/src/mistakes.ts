/**
 * V-13 «Кузница ошибок» (Mistake Forge) & Adaptive Error Remediation.
 *
 * Every wrong answer in a lesson moment, lesson quiz, boss raid, or cooperative
 * dungeon is forged into a structured MistakeEntry with a deterministic Sage's
 * Hint (`hint`) and trap analysis (`explanation`) grounded in course units.
 *
 * Students revisit open mistakes in `#/mistakes`, study the hint without being
 * handed the answer index, and reforge the mistake by picking the right answer:
 *   - Wrong retry: increments `missCount`, updates `chosenIndex`, and adapts
 *     the hint to the newly chosen trap option.
 *   - Correct retry: marks `status = "resolved"`, sets `resolvedAt`, awards
 *     +15 XP (`mistake_resolved`), touches the student's streak, and grants a
 *     raid battle item (`potion` | `shield` | `insight`).
 */
import { uuid } from "./auth";
import type { Region } from "./store";
import { awardXp, streakOf, touchStreak, XP, type GamifyStore } from "./gamify";
import { grantItem, type ItemKind, ITEM_KINDS } from "./items";
import type { LearningUnit } from "./bookpipe";

export type MistakeSource = "moment" | "quiz" | "raid" | "dungeon";
export type MistakeStatus = "open" | "resolved";

export interface MistakeEntry {
  id: string;
  region: Region;
  userId: string;
  courseId: string;
  lessonId: string | null;
  source: MistakeSource;
  prompt: string;
  options: string[];
  chosenIndex: number;
  correctIndex: number;
  hint: string;
  explanation: string;
  missCount: number;
  status: MistakeStatus;
  createdAt: number;
  resolvedAt: number | null;
}

export interface RecordMistakeInput {
  id?: string;
  region?: Region;
  userId: string;
  courseId: string;
  lessonId?: string | null;
  source: MistakeSource;
  prompt: string;
  options: string[];
  chosenIndex: number;
  correctIndex: number;
  hint?: string;
  explanation?: string;
  createdAt?: number;
  dedupeWindowMs?: number;
}

export interface MistakeStats {
  openCount: number;
  resolvedCount: number;
  streakRepairedCount: number;
}

export interface MistakeListResult {
  mistakes: MistakeEntry[];
  open: MistakeEntry[];
  resolved: MistakeEntry[];
  stats: MistakeStats;
}

export type ResolveMistakeResult =
  | { ok: false; error: "NOT_FOUND" | "ALREADY_RESOLVED" | "BAD_ANSWER" }
  | {
      ok: false;
      correct: false;
      hint: string;
      explanation: string;
      missCount: number;
      mistake: MistakeEntry;
    }
  | {
      ok: true;
      correct: true;
      xpAwarded: number;
      itemGranted: ItemKind;
      mistake: MistakeEntry;
    };

export interface MistakeStore {
  put(entry: MistakeEntry): void;
  byId(id: string): MistakeEntry | undefined;
  all(): MistakeEntry[];
  recordMistake(input: RecordMistakeInput, units?: LearningUnit[]): MistakeEntry;
  listForUser(
    userId: string,
    opts?: { courseId?: string; status?: MistakeStatus },
  ): MistakeListResult;
  resolveMistake(
    id: string,
    userId: string,
    answerIndex: number,
    gamify?: GamifyStore,
    units?: LearningUnit[],
  ): ResolveMistakeResult;
}

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "of", "to", "in", "on", "for", "with",
  "is", "are", "was", "were", "be", "been", "being", "what", "which", "how",
  "why", "when", "where", "who", "does", "do", "did", "from", "into", "that",
  "this", "these", "those", "equal", "equals",
]);

const tokenize = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z\u0900-\u097f\u0980-\u09ff\u0b80-\u0bff0-9]+/i)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));

/** Find the best matching LearningUnit for a question prompt. */
const matchUnit = (prompt: string, units?: LearningUnit[]): LearningUnit | undefined => {
  if (!units || units.length === 0) return undefined;
  const qWords = new Set(tokenize(prompt));
  let best: LearningUnit | undefined;
  let bestScore = 0;
  for (const u of units) {
    const hay = `${u.title} ${u.objective} ${u.summary} ${(u.mistakes ?? []).join(" ")}`;
    let score = 0;
    for (const w of tokenize(hay)) {
      if (qWords.has(w)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      best = u;
    }
  }
  return best ?? units[0];
};

/**
 * Deterministic scaffolding generator:
 * Explains why `options[chosenIndex]` was a tempting trap and provides a
 * guiding conceptual clue without leaking `options[correctIndex]` or its index.
 */
export const buildScaffolding = (
  prompt: string,
  options: string[],
  chosenIndex: number,
  correctIndex: number,
  units?: LearningUnit[],
): { hint: string; explanation: string } => {
  const chosenText = (options[chosenIndex] ?? `#${chosenIndex + 1}`).trim();
  const unit = matchUnit(prompt, units);

  // Extract conceptual guidance from matched unit if available
  const unitMistakeTip =
    unit?.mistakes && unit.mistakes.length > 0 ? unit.mistakes[0]! : null;
  const unitObjective = unit?.objective?.trim() || unit?.summary?.trim() || null;

  // Detect common numeric / fraction / operation patterns for tailored trap analysis
  const hasFraction = /\d+\s*\/\s*\d+/.test(prompt) || /\d+\s*\/\s*\d+/.test(chosenText);
  const hasPercentOrDecimal = /%|0\.\d+/.test(prompt) || /%|0\.\d+/.test(chosenText);

  let trapReason: string;
  if (unitMistakeTip) {
    trapReason = `Option "${chosenText}" is a classic trap: ${unitMistakeTip}`;
  } else if (hasFraction) {
    trapReason = `Option "${chosenText}" usually happens when numerators and denominators are combined directly without checking for a common denominator or simplifying equal parts.`;
  } else if (hasPercentOrDecimal) {
    trapReason = `Option "${chosenText}" often comes from shifting the decimal place or comparing raw digits before converting both values to the same unit.`;
  } else {
    trapReason = `Option "${chosenText}" addresses only part of the condition in "${prompt}". Re-check the key relationship in the question stem before picking.`;
  }

  // A hint must never name the right answer, not even through the unit title
  // (a lesson called "Third Person template" IS the answer to "which template...").
  const correctText = (options[correctIndex] ?? "").trim();
  const leaks = (text: string) => mentionsAnswer(text, correctText);
  const clues = [
    unitObjective ? `Sage's Clue (${unit?.title ?? "Core Concept"}): ${unitObjective}` : null,
    unitObjective ? `Sage's Clue: ${unitObjective}` : null,
    hasFraction ? `Sage's Clue: Rewrite each part over a shared denominator first, then compare or combine only the numerators.` : null,
    `Sage's Clue: Break the question into two steps. First rule out options that break the core definition, then check your pick against the rule of the lesson.`,
  ];
  const safeClue = clues.find((c): c is string => !!c && !leaks(c))
    ?? `Sage's Clue: Re-read the question and rule out options that break the main rule of this lesson.`;
  const safeTrap = leaks(trapReason)
    ? `Option "${chosenText}" matches only part of the question. Re-check the key relationship before picking.`
    : trapReason;

  return {
    hint: safeClue,
    explanation: safeTrap,
  };
};

const norm = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
/** True when `text` names `answer`: the whole answer appears, or every
 *  meaningful word of it (4+ letters) does. Short answers ("Blank") are checked
 *  as whole words so "blanket" does not count. */
export const mentionsAnswer = (text: string, answer: string): boolean => {
  const a = norm(answer);
  if (a.length < 3) return false;
  const t = ` ${norm(text)} `;
  if (t.includes(` ${a} `)) return true;
  const words = a.split(" ").filter((w) => w.length >= 4);
  return words.length > 0 && words.every((w) => t.includes(` ${w} `) || t.includes(` ${w}s `));
};

/** Pick a deterministic raid battle item reward for resolving a mistake. */
const rewardItemKind = (mistakeId: string, missCount: number): ItemKind => {
  let h = missCount;
  for (let i = 0; i < mistakeId.length; i++) {
    h = (h * 31 + mistakeId.charCodeAt(i)) >>> 0;
  }
  return ITEM_KINDS[h % ITEM_KINDS.length]!;
};

const sortMistakes = (list: MistakeEntry[]): MistakeEntry[] =>
  [...list].sort((a, b) => b.missCount - a.missCount || b.createdAt - a.createdAt);

export const memMistakeStore = (): MistakeStore => {
  const m = new Map<string, MistakeEntry>();
  // per-learner index: lists and dedupe read one learner's entries, not everyone's
  const byUser = new Map<string, Map<string, MistakeEntry>>();
  const userEntries = (userId: string) => [...(byUser.get(userId)?.values() ?? [])];

  const store: MistakeStore = {
    put(entry) {
      const prev = m.get(entry.id);
      if (prev && prev.userId !== entry.userId) byUser.get(prev.userId)?.delete(entry.id);
      m.set(entry.id, entry);
      (byUser.get(entry.userId) ?? byUser.set(entry.userId, new Map()).get(entry.userId)!).set(entry.id, entry);
    },
    byId(id) {
      return m.get(id);
    },
    all() {
      return [...m.values()];
    },
    recordMistake(input, units) {
      const normPrompt = input.prompt.trim();
      const opts = Array.isArray(input.options) ? input.options.map(String) : [];
      const chosenIndex = Number.isInteger(input.chosenIndex) ? input.chosenIndex : 0;
      const correctIndex = Number.isInteger(input.correctIndex) ? input.correctIndex : 0;

      // Deduplicate by (userId, courseId, prompt) if an open entry already exists
      const existing = userEntries(input.userId).find(
        (e) =>
          e.courseId === input.courseId &&
          e.prompt.trim() === normPrompt &&
          e.status === "open",
      );

      const generated = buildScaffolding(
        normPrompt,
        opts.length ? opts : existing?.options ?? [],
        chosenIndex,
        correctIndex,
        units,
      );

      if (existing) {
        if (
          input.dedupeWindowMs &&
          existing.chosenIndex === chosenIndex &&
          Date.now() - existing.createdAt <= input.dedupeWindowMs
        ) {
          return existing;
        }
        const updated: MistakeEntry = {
          ...existing,
          lessonId: input.lessonId !== undefined ? input.lessonId : existing.lessonId,
          source: input.source ?? existing.source,
          options: opts.length ? opts : existing.options,
          chosenIndex,
          correctIndex,
          hint: input.hint?.trim() || generated.hint,
          explanation: input.explanation?.trim() || generated.explanation,
          missCount: existing.missCount + 1,
        };
        store.put(updated);
        return updated;
      }

      const entry: MistakeEntry = {
        id: input.id ?? uuid(),
        region: input.region ?? "in",
        userId: input.userId,
        courseId: input.courseId,
        lessonId: input.lessonId ?? null,
        source: input.source,
        prompt: normPrompt,
        options: opts,
        chosenIndex,
        correctIndex,
        hint: input.hint?.trim() || generated.hint,
        explanation: input.explanation?.trim() || generated.explanation,
        missCount: 1,
        status: "open",
        createdAt: input.createdAt ?? Date.now(),
        resolvedAt: null,
      };
      store.put(entry);
      return entry;
    },
    listForUser(userId, opts) {
      const userAll = userEntries(userId).filter(
        (e) => !opts?.courseId || e.courseId === opts.courseId,
      );
      const open = sortMistakes(userAll.filter((e) => e.status === "open"));
      const resolved = sortMistakes(userAll.filter((e) => e.status === "resolved"));
      const filtered =
        opts?.status === "open"
          ? open
          : opts?.status === "resolved"
            ? resolved
            : sortMistakes(userAll);
      return {
        mistakes: filtered,
        open,
        resolved,
        stats: {
          openCount: open.length,
          resolvedCount: resolved.length,
          streakRepairedCount: resolved.length,
        },
      };
    },
    resolveMistake(id, userId, answerIndex, gamify, units) {
      const existing = m.get(id);
      if (!existing || existing.userId !== userId) {
        return { ok: false, error: "NOT_FOUND" };
      }
      if (existing.status === "resolved") {
        return { ok: false, error: "ALREADY_RESOLVED" };
      }
      if (
        !Number.isInteger(answerIndex) ||
        answerIndex < 0 ||
        (existing.options.length > 0 && answerIndex >= existing.options.length)
      ) {
        return { ok: false, error: "BAD_ANSWER" };
      }

      if (answerIndex !== existing.correctIndex) {
        const generated = buildScaffolding(
          existing.prompt,
          existing.options,
          answerIndex,
          existing.correctIndex,
          units,
        );
        const updated: MistakeEntry = {
          ...existing,
          chosenIndex: answerIndex,
          missCount: existing.missCount + 1,
          hint: generated.hint,
          explanation: generated.explanation,
        };
        store.put(updated);
        return {
          ok: false,
          correct: false,
          hint: updated.hint,
          explanation: updated.explanation,
          missCount: updated.missCount,
          mistake: updated,
        };
      }

      const resolvedEntry: MistakeEntry = {
        ...existing,
        chosenIndex: answerIndex,
        status: "resolved",
        resolvedAt: Date.now(),
      };
      store.put(resolvedEntry);

      const itemKind = rewardItemKind(resolvedEntry.id, resolvedEntry.missCount);
      if (gamify) {
        awardXp(gamify, userId, "mistake_resolved", resolvedEntry.courseId);
        touchStreak(streakOf(gamify, userId));
        grantItem(gamify, {
          userId,
          courseId: resolvedEntry.courseId,
          kind: itemKind,
          sourceId: `mistake:${resolvedEntry.id}`,
        });
      }

      return {
        ok: true,
        correct: true,
        xpAwarded: XP.mistake_resolved,
        itemGranted: itemKind,
        mistake: resolvedEntry,
      };
    },
  };

  return store;
};

/** Public view of a mistake entry: hides `correctIndex` while status is `open`. */
export const publicMistake = (
  e: MistakeEntry,
  meta?: { courseTitle?: string; lessonTitle?: string | null },
) => ({
  id: e.id,
  region: e.region,
  userId: e.userId,
  courseId: e.courseId,
  courseTitle: meta?.courseTitle ?? e.courseId,
  lessonId: e.lessonId,
  lessonTitle: meta?.lessonTitle ?? null,
  source: e.source,
  prompt: e.prompt,
  options: e.options,
  chosenIndex: e.chosenIndex,
  ...(e.status === "resolved" ? { correctIndex: e.correctIndex } : {}),
  hint: e.hint,
  explanation: e.explanation,
  missCount: e.missCount,
  status: e.status,
  createdAt: e.createdAt,
  resolvedAt: e.resolvedAt,
});
