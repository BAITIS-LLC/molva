// card-questions.ts — V-card activation questions.
//
// Each knowledge card, when activated in battle, asks a question whose TYPE
// matches the card's current activation level (1..10). The 10 types form the
// gradation ladder (see rpg.ts ACTIVATION_LEVELS):
//
//   L1 truefalse  L2 choice2  L3 choice3  L4 choice4  L5 choice5
//   L6 choice6    L7 freetext L8 fixerror L9 solve    L10 riddle
//
// Content strategy: every question is built from REAL course content — the
// lesson's quiz and in-video moments, the unit's objective and summary, and the
// course glossary. Nothing is invented from a title, and nothing is asked that
// the student has not been shown. When the wanted level's type cannot be built
// from the available content, the nearest level that CAN be built is used, so a
// card always asks an answerable question.
//
// Invariants shared with raid.ts / dungeons.ts:
//  - choice* and truefalse store the correct option INDEX as a MAC (never sent
//    to the client). freetext/fixerror/solve/riddle store a MAC of the
//    normalised answer (normAnswer from qrcards.ts).
//  - the correct answer never leaves the server, and no hint names it.
//  - when no content supports any question, `unavailable` is set and the caller
//    must not offer the card — an unanswerable question is never served.

import { createHash } from "node:crypto";
import { normAnswer } from "./qrcards";
import { ACTIVATION_LEVELS, MAX_ACTIVATION_LEVEL, questionTypeForLevel, type QuestionType, type UnitCard } from "./rpg";

/** One authored multiple-choice question from a lesson package (quiz or moment). */
export interface ContentQuestion {
  prompt: string;
  options: string[];
  correct: number;
  /** set when the question comes from a moment: the lesson the student saw it in */
  lessonId?: string;
}

/** A real term and the sentence that defines it (course glossary or unit objective). */
export interface ContentDefinition { term: string; def: string }

/** Everything real that is known about the unit behind a card. */
/** A teacher-authored question for one grade of a battle card (Studio-authored). */
export interface AuthoredCardQuestion {
  prompt: string;
  options?: string[];
  correctIndex?: number;
  answer?: string;
  wrongExample?: string;
  hint?: string;
}

/** A card's content bundle. */ export interface CardContent {
  /** authored MCQ from the lesson's quiz and in-video moments */
  quizzes: ContentQuestion[];
  /** declarative sentences the student has read: unit objective, summary, glossary definitions */
  statements: string[];
  /** real terms of the course — the correct answer's vocabulary and the distractor pool */
  terms: string[];
  /** term → defining sentence, for the riddle */
  definitions: ContentDefinition[];
  /** titles of the course's other units — real, plausible wrong options */
  otherTitles: string[];
}

export const emptyCardContent = (): CardContent => ({ quizzes: [], statements: [], terms: [], definitions: [], otherTitles: [] });

export interface CardQuestion {
  cardId: string;
  level: number;
  type: QuestionType;
  prompt: string;
  /** the level whose type was actually used (differs from `level` when the wanted type could not be built) */
  askedLevel?: number;
  /** where the question came from — never a generated stub */
  source: "authored" | "content";
  /** choice / truefalse */
  options?: string[];
  correctIndexMac?: string;
  /** freetext / fixerror / solve / riddle */
  answerMac?: string;
  /** fixerror: the example with a deliberate mistake for the student to correct */
  wrongExample?: string;
  /** optional free-form hint (never the answer) shown after a first wrong try */
  hint?: string;
  /** set when no real content can support any question for this card */
  unavailable?: "NO_CONTENT";
}

const mac = (s: string) => createHash("sha256").update(`vcard|${s}`).digest("hex");
const choiceIndexMac = (cardId: string, level: number, index: number) =>
  mac(`choice|${cardId}|${level}|${index}`);
const answerMac = (cardId: string, level: number, answer: string) =>
  mac(`answer|${cardId}|${level}|${normAnswer(answer)}`);

/** Deterministic 0..1 from a seed string (xorshift-ish via sha256 bytes). */
function rng(seed: string): () => number {
  let h = createHash("sha256").update(seed).digest();
  let i = 0;
  return () => {
    if (i >= h.length - 3) { h = createHash("sha256").update(h).digest(); i = 0; }
    const v = (h[i]! << 16) | (h[i + 1]! << 8) | h[i + 2]!;
    i += 3;
    return v / 0xffffff;
  };
}

const pick = <T,>(xs: readonly T[], rnd: () => number): T => xs[Math.floor(rnd() * xs.length) % xs.length]!;

const isRu = (s: string) => /[а-яёА-ЯЁ]/.test(s);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wholeWord = (term: string, flags = "i") => new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRe(term)})($|[^\\p{L}\\p{N}])`, flags);

/** A term is usable as a blank/answer when it is a real, specific word or phrase. */
const usableTerm = (t: string) => t.trim().length >= 3 && !/^\d+$/.test(t.trim());

/** Build the content bundle for a card from the real course sources. Pure. */
export function buildCardContent(input: {
  queries?: ContentQuestion[];
  statements?: string[];
  terms?: string[];
  definitions?: ContentDefinition[];
  otherTitles?: string[];
}): CardContent {
  const seenQ = new Set<string>();
  const quizzes = (input.queries ?? []).filter((q) => {
    if (!q.prompt?.trim() || !Array.isArray(q.options) || q.options.length < 2) return false;
    if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= q.options.length) return false;
    const key = normAnswer(q.prompt);
    if (seenQ.has(key)) return false;
    seenQ.add(key);
    return true;
  });
  const seenS = new Set<string>();
  const statements = (input.statements ?? [])
    .map((s) => s.trim())
    .filter((s) => s.length >= 20 && s.length <= 320)
    .filter((s) => { const k = normAnswer(s); if (seenS.has(k)) return false; seenS.add(k); return true; });
  const terms = [...new Set((input.terms ?? []).map((t) => t.trim()).filter(usableTerm))];
  const definitions = (input.definitions ?? []).filter((d) => usableTerm(d.term) && d.def.trim().length >= 20);
  const otherTitles = [...new Set((input.otherTitles ?? []).map((t) => t.trim()).filter(usableTerm))];
  const out: CardContent = { quizzes, statements, terms, definitions, otherTitles };
  return out;
}

/** Statements that read as a claim the student can judge (used by truefalse). */
const claimStatements = (c: CardContent): string[] =>
  c.statements.filter((s) => s.split(/\s+/).length >= 5);

/** A term that occurs exactly once in the statement — a clean blank. */
const blankableTerm = (statement: string, terms: string[]): string | null => {
  for (const t of terms) {
    const hits = statement.match(new RegExp(escapeRe(t), "gi"));
    if (hits?.length === 1) return t;
  }
  return null;
};

/** Replace a term in a statement with a different real term of the same course. */
const falsify = (statement: string, terms: string[], rnd: () => number): { text: string; original: string; replacement: string } | null => {
  const candidates = terms.filter((t) => wholeWord(t).test(statement));
  if (!candidates.length) return null;
  const original = pick(candidates, rnd);
  // the wrong word must read as a substitution: same number of words as the
  // term, so it never deforms the sentence honestly
  const pool = terms.filter((t) => normAnswer(t) !== normAnswer(original) && t.split(/\s+/).length === original.split(/\s+/).length);
  if (!pool.length) return null;
  const replacement = pick(pool, rnd);
  const text = statement.replace(wholeWord(original), (m) => m.replace(original, replacement));
  return { text, original, replacement };
};

const NUMERIC = /^-?\d+(?:[.,]\d+)?$/;
const numericQuiz = (c: CardContent) =>
  c.quizzes.find((q) => q.options.every((o) => NUMERIC.test(o.trim())) && q.options.length >= 2) ?? null;

/** Whether a level's type can be built from this content. */
export function levelBuildable(level: number, c: CardContent): boolean {
  const type = questionTypeForLevel(level);
  switch (type) {
    case "truefalse":
      return claimStatements(c).length > 0;
    case "choice2":
    case "choice3":
    case "choice4":
    case "choice5":
    case "choice6": {
      const n = Number(type.slice(6));
      return c.quizzes.some((q) => q.options.length >= Math.min(n, 2));
    }
    case "freetext":
      return c.statements.some((s) => blankableTerm(s, c.terms) !== null);
    case "fixerror":
      return c.statements.some((s) => falsify(s, c.terms, () => 0) !== null);
    case "solve":
      return numericQuiz(c) !== null;
    case "riddle":
      return c.definitions.length > 0;
  }
}

/** The level whose type will actually be asked: `wanted` when buildable, else the
 *  nearest buildable level (ties prefer the easier, lower level). */
export function resolveQuestionLevel(wanted: number, c: CardContent): number | null {
  const w = Math.min(MAX_ACTIVATION_LEVEL, Math.max(1, wanted));
  if (levelBuildable(w, c)) return w;
  for (let d = 1; d < MAX_ACTIVATION_LEVEL; d++) {
    const down = w - d, up = w + d;
    if (down >= 1 && levelBuildable(down, c)) return down;
    if (up <= MAX_ACTIVATION_LEVEL && levelBuildable(up, c)) return up;
  }
  return null;
}

/** Positions the correct option at a seeded index and returns the shuffled list. */
const orderOptions = (correct: string, wrong: string[], rnd: () => number): { options: string[]; index: number } => {
  const all = [correct, ...wrong];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return { options: all, index: all.findIndex((o) => o === correct) };
};

/** Real wrong options. Only a DIFFERENT card's unit title is a believable wrong
 *  answer to "which unit is this?"; the course's own glossary terms are real
 *  content but would be arbitrary choices here, so they are never mixed in. */
const wrongPool = (c: CardContent, correct: string): string[] => {
  const seen = new Set([normAnswer(correct)]);
  const out: string[] = [];
  for (const x of c.otherTitles) {
    const k = normAnswer(x);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
  }
  return out;
};

/** A generic, answer-free nudge. */
const safeHint = (ru: boolean, kind: "recall" | "spot" | "define"): string => {
  if (kind === "spot") return ru ? "Сравните утверждение с тем, что сказано в уроке." : "Compare the statement with what the lesson says.";
  if (kind === "define") return ru ? "Вспомните, какой термин курса подходит под это определение." : "Recall which course term this definition belongs to.";
  return ru ? "Вернитесь к формулировке в уроке и проверьте свой ответ по ней." : "Go back to the wording in the lesson and check your answer against it.";
};

/**
 * Generate the activation question for a card at a given level, from real content.
 * Levels map to question types via questionTypeForLevel; when the wanted type
 * cannot be built, the nearest buildable level is asked (`askedLevel`).
 */
export function cardQuestion(
  card: UnitCard,
  level = card.activationLevel,
  context?: { question?: AuthoredCardQuestion; content?: CardContent },
  options: { questionType?: QuestionType; maxLevel?: number } = {},
): CardQuestion {
  const maxLevel = options.maxLevel ?? MAX_ACTIVATION_LEVEL;
  const wanted = Math.min(maxLevel, Math.max(1, level));
  const authored = context?.question;
  const base = { cardId: card.id, level: wanted, source: "content" as const };

  // A teacher-authored question always wins: her content, her answer.
  if (authored?.prompt) {
    const common = {
      ...base, source: "authored" as const, type: options.questionType ?? questionTypeForLevel(wanted), askedLevel: wanted,
      prompt: authored.prompt,
      ...(authored.wrongExample ? { wrongExample: authored.wrongExample } : {}),
      ...(authored.hint ? { hint: authored.hint } : {}),
    };
    if (authored.options && authored.correctIndex !== undefined) {
      return { ...common, options: authored.options, correctIndexMac: choiceIndexMac(card.id, wanted, authored.correctIndex) };
    }
    if (authored.answer) return { ...common, answerMac: answerMac(card.id, wanted, authored.answer) };
  }

  const content = context?.content ?? emptyCardContent();
  // A caller that pins a type (battle-card templates) gets exactly that type, or nothing.
  const pinned = options.questionType;
  const askedLevel = pinned
    ? ACTIVATION_LEVELS.indexOf(pinned) + 1
    : resolveQuestionLevel(wanted, content);
  if (askedLevel === null || askedLevel < 1) return { ...base, type: pinned ?? questionTypeForLevel(wanted), prompt: "", unavailable: "NO_CONTENT" };
  const type = pinned ?? questionTypeForLevel(askedLevel);
  const seed = `q|${card.id}|${wanted}|${type}`;
  const rnd = rng(seed);
  const out = generate(card.id, type, content, rnd, askedLevel, wanted);
  if (!out) {
    if (!pinned) {
      // the pinned type was absent but another level was buildable
      const fallback = resolveQuestionLevel(wanted, content);
      if (fallback !== null) {
        const fbType = questionTypeForLevel(fallback);
        const fb = generate(card.id, fbType, content, rng(`q|${card.id}|${wanted}|${fbType}`), fallback, wanted);
        if (fb) return { ...base, ...fb };
      }
    }
    return { ...base, type, prompt: "", unavailable: "NO_CONTENT" };
  }
  return { ...base, ...out };
}

function generate(
  cardId: string, type: QuestionType, c: CardContent, rnd: () => number, askedLevel: number, wanted: number,
): Omit<CardQuestion, "cardId" | "level" | "source"> | null {
  const common = { askedLevel, type };
  switch (type) {
    case "truefalse": {
      const statements = claimStatements(c);
      if (!statements.length) return null;
      const truth = rnd() > 0.5;
      const original = pick(statements, rnd);
      let statement = original;
      if (!truth) {
        const f = falsify(original, c.terms, rnd);
        if (!f) return null; // cannot build an honest false claim from this content
        statement = f.text;
      }
      const ru = isRu(statement);
      const opts = ru ? ["Правда", "Ложь"] : ["True", "False"];
      const idx = truth ? 0 : 1;
      return {
        ...common,
        prompt: statement,
        options: opts,
        correctIndexMac: choiceIndexMac(cardId, askedLevel, idx),
        hint: safeHint(ru, "spot"),
      };
    }
    case "choice2":
    case "choice3":
    case "choice4":
    case "choice5":
    case "choice6": {
      const n = Number(type.slice(6));
      if (!c.quizzes.length) return null;
      // prefer an authored question that already has the level's number of options
      const exact = c.quizzes.filter((q) => q.options.length === n);
      const enough = c.quizzes.filter((q) => q.options.length >= n);
      const q = exact.length ? pick(exact, rnd) : enough.length ? pick(enough, rnd) : pick(c.quizzes, rnd);
      const correct = q.options[q.correct]!;
      const authoredWrong = q.options.filter((o, i) => i !== q.correct);
      const need = n - 1 - authoredWrong.length;
      const pad = need > 0 ? wrongPool(c, correct).filter((w) => !authoredWrong.some((a) => normAnswer(a) === normAnswer(w))).slice(0, need) : [];
      const { options, index } = orderOptions(correct, [...authoredWrong, ...pad], rnd);
      if (options.length < 2) return null;
      return {
        ...common,
        prompt: q.prompt,
        options,
        correctIndexMac: choiceIndexMac(cardId, askedLevel, index),
        hint: safeHint(isRu(q.prompt), "recall"),
      };
    }
    case "freetext": {
      const pool = c.statements.map((s) => ({ s, term: blankableTerm(s, c.terms) })).filter((x): x is { s: string; term: string } => x.term !== null);
      if (!pool.length) return null;
      const { s, term } = pick(pool, rnd);
      const blanked = s.replace(wholeWord(term), (m) => m.replace(new RegExp(escapeRe(term), "i"), "____"));
      const ru = isRu(s);
      return {
        ...common,
        prompt: ru ? `Заполните пропуск: ${blanked}` : `Fill in the blank: ${blanked}`,
        answerMac: answerMac(cardId, askedLevel, term),
        hint: safeHint(ru, "recall"),
      };
    }
    case "fixerror": {
      const pool = c.statements.map((s) => ({ s, f: falsify(s, c.terms, rnd) })).filter((x): x is { s: string; f: NonNullable<ReturnType<typeof falsify>> } => x.f !== null);
      if (!pool.length) return null;
      const { s, f } = pick(pool, rnd);
      void s;
      const ru = isRu(f.text);
      return {
        ...common,
        prompt: ru ? "В утверждении одно слово заменено неверным. Напишите правильное слово." : "One word in this statement was replaced with the wrong one. Write the correct word.",
        wrongExample: f.text,
        answerMac: answerMac(cardId, askedLevel, f.original),
        hint: safeHint(ru, "spot"),
      };
    }
    case "solve": {
      const q = numericQuiz(c);
      if (!q) return null;
      const answer = q.options[q.correct]!;
      const ru = isRu(q.prompt);
      return {
        ...common,
        prompt: ru ? `${q.prompt} (ответ — число)` : `${q.prompt} (answer with a number)`,
        answerMac: answerMac(cardId, askedLevel, answer),
        hint: safeHint(ru, "recall"),
      };
    }
    case "riddle": {
      if (!c.definitions.length) return null;
      const d = pick(c.definitions, rnd);
      // the definition must not name the term, or the riddle answers itself
      if (wholeWord(d.term).test(d.def)) return null;
      const ru = isRu(d.def);
      return {
        ...common,
        prompt: ru ? `Что это? ${d.def}` : `What is it? ${d.def}`,
        answerMac: answerMac(cardId, askedLevel, d.term),
        hint: safeHint(ru, "define"),
      };
    }
  }
}

/** Verify a choice answer against its MAC. */
export function verifyChoice(q: CardQuestion, index: number): boolean {
  if (!q.options || q.correctIndexMac === undefined) return false;
  if (!Number.isInteger(index) || index < 0 || index >= q.options.length) return false;
  return choiceIndexMac(q.cardId, q.askedLevel ?? q.level, index) === q.correctIndexMac;
}

/** Verify a free-text answer (freetext/fixerror/solve/riddle) after normalisation. */
export function verifyAnswer(q: CardQuestion, answer: string): boolean {
  if (q.answerMac === undefined) return false;
  return answerMac(q.cardId, q.askedLevel ?? q.level, answer) === q.answerMac;
}

/** The correct answer index for choice/truefalse (server-side only — never sent). */
export const correctChoiceIndex = (q: CardQuestion): number =>
  q.options?.findIndex((_, i) => choiceIndexMac(q.cardId, q.askedLevel ?? q.level, i) === q.correctIndexMac) ?? -1;
