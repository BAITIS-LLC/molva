/**
 * "Study strike": an extra attack in the boss battle that is earned by reading.
 *
 * The learner taps to unlock a short passage from the course (the tapping is only the
 * client's game feel), reads it, and answers one question about it. Rules kept here:
 *  - the passage and the question come from the course itself (glossary definitions,
 *    the lesson summary, the lesson's own quiz) — nothing is invented;
 *  - the right option never leaves the server before the answer;
 *  - the answer counts only after a minimum reading time measured by the server from
 *    the moment the passage was opened, so tapping fast or an auto-clicker gains nothing;
 *  - a wrong answer costs nothing but the bonus: the learner sees the explanation and
 *    the sentence in the text that held the answer (reading is the point, not fear);
 *  - one study strike per STUDY_EVERY of the learner's own battle actions.
 */
import { createHash, randomBytes } from "node:crypto";

export const STUDY_EVERY = 3;          // own actions between two study strikes
export const STUDY_DAMAGE = 1;         // an extra hit, smaller than a knowledge card
export const STUDY_TAPS = 12;          // taps the client asks for to unlock the text (game feel only)
export const STUDY_TTL_MS = 10 * 60_000;
export const PASSAGE_MAX = 700;
export const MIN_READ_MS = 3_000, MAX_READ_MS = 15_000, READ_MS_PER_CHAR = 35;

export interface StudyGlossary { term: string; definition: string }
export interface StudyLesson { lessonId: string; title: string; summary?: string; quiz: { prompt: string; options: string[]; correct: number }[] }
export interface StudyUnit { lessonId: string | null; title: string; summary: string }
export interface StudySources { lessons: StudyLesson[]; glossary: StudyGlossary[]; units?: StudyUnit[] }

/** Cheap check for the battle view: can this course give a study strike at all? */
export function studyAvailable(src: StudySources): boolean {
  if (src.glossary.filter((g) => g.term.trim() && g.definition.trim()).length >= 3) return true;
  if (src.lessons.some((l) => l.summary?.trim() && l.quiz.some((q) => q.options.length >= 2 && textHolds(clip(l.summary!.trim(), PASSAGE_MAX), q.options[q.correct] ?? "")))) return true;
  return usableUnits(src).length >= 3;
}
const usableUnits = (src: StudySources) => {
  const seen = new Set<string>();
  return (src.units ?? []).filter((u) => u.summary.trim().length >= 40 && u.title.trim() && !seen.has(u.title) && (seen.add(u.title), true));
};

export interface OpenStudy {
  id: string; lessonId: string | null; title: string; passage: string;
  prompt: string; options: string[]; correct: number; explanation: string; quote: string;
  openedAt: number; minReadMs: number;
}

/** Does the text hold this answer as a whole word or phrase (not inside another word)? */
export function textHolds(text: string, answer: string): boolean {
  const a = answer.toLowerCase().replace(/\s+/g, " ").trim();
  if (!a) return false;
  const esc = a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, "u").test(text.toLowerCase().replace(/\s+/g, " "));
}

export const minReadMsFor = (passage: string) => Math.max(MIN_READ_MS, Math.min(MAX_READ_MS, passage.length * READ_MS_PER_CHAR));
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** Shuffle a copy; returns the new index of the item that was at `keep`. */
function shuffleKeep<T>(xs: T[], keep: number, rnd: () => number): { out: T[]; at: number } {
  const idx = xs.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j]!, idx[i]!]; }
  return { out: idx.map((i) => xs[i]!), at: idx.indexOf(keep) };
}

/**
 * Pick a passage and a question. Preference:
 *  1. a glossary entry (+ the lesson summary that mentions it): "what is X, by the text?" —
 *     options are definitions from the same glossary;
 *  2. a lesson summary with that lesson's own quiz question.
 * Returns null when the course has nothing to read from.
 */
export function buildStudy(src: StudySources, preferLessonId: string | null, now: number, rnd: () => number = Math.random): OpenStudy | null {
  const id = randomBytes(8).toString("hex");
  const gl = src.glossary.filter((g) => g.term.trim() && g.definition.trim());
  const lessons = [...src.lessons].sort((a, b) => (a.lessonId === preferLessonId ? -1 : b.lessonId === preferLessonId ? 1 : 0));
  if (gl.length >= 3) {
    const g = gl[Math.floor(rnd() * gl.length)]!;
    const home = lessons.find((l) => l.summary && l.summary.toLowerCase().includes(g.term.toLowerCase())) ?? null;
    const sentence = `${g.term} — ${g.definition}`;
    const passage = clip(home?.summary ? `${home.summary}\n\n${sentence}` : sentence, 700);
    const others = gl.filter((x) => x !== g).sort(() => rnd() - 0.5).slice(0, 2).map((x) => clip(x.definition, 160));
    const { out, at } = shuffleKeep([clip(g.definition, 160), ...others], 0, rnd);
    return { id, lessonId: home?.lessonId ?? null, title: home?.title ?? g.term, passage, prompt: `Что такое «${g.term}», судя по тексту?`, options: out, correct: at,
      explanation: `В тексте сказано: ${sentence}`, quote: sentence, openedAt: now, minReadMs: minReadMsFor(passage) };
  }
  for (const l of lessons) {
    // the lesson's own question is used only when the text shown actually holds its answer
    if (!l.summary?.trim()) continue;
    const passage = clip(l.summary.trim(), PASSAGE_MAX);
    // checked against the text actually shown, after clipping
    const q = l.quiz.find((x) => x.options.length >= 2 && x.correct >= 0 && x.correct < x.options.length && textHolds(passage, x.options[x.correct]!));
    if (!q) continue;
    const { out, at } = shuffleKeep(q.options, q.correct, rnd);
    return { id, lessonId: l.lessonId, title: l.title, passage, prompt: q.prompt, options: out, correct: at,
      explanation: `Верный ответ: «${q.options[q.correct]}». Подробности — в уроке «${l.title}».`, quote: passage, openedAt: now, minReadMs: minReadMsFor(passage) };
  }
  // 3. a unit's summary: "what is this text mainly about?" — options are unit titles
  const units = usableUnits(src);
  if (units.length >= 3) {
    const u = units.find((x) => x.lessonId === preferLessonId) ?? units[Math.floor(rnd() * units.length)]!;
    const passage = clip(u.summary.trim(), 700);
    const others = units.filter((x) => x !== u).sort(() => rnd() - 0.5).slice(0, 2).map((x) => x.title);
    const { out, at } = shuffleKeep([u.title, ...others], 0, rnd);
    return { id, lessonId: u.lessonId, title: "Страница из курса", passage, prompt: "О чём в основном этот текст?", options: out, correct: at,
      explanation: `Он о теме «${u.title}».`, quote: passage, openedAt: now, minReadMs: minReadMsFor(passage) };
  }
  return null;
}

/** What the client may see: no right option, no explanation until answered. */
export const publicStudy = (s: OpenStudy, now: number) => ({
  id: s.id, title: s.title, passage: s.passage, prompt: s.prompt, options: s.options, taps: STUDY_TAPS,
  minReadMs: s.minReadMs, readLeftMs: Math.max(0, s.openedAt + s.minReadMs - now),
});

/** May this learner open a study strike now? `actions` = own battle actions so far. */
export function studyGate(actions: number, lastStudyAt: number | undefined): { ready: boolean; inActions: number } {
  const since = actions - (lastStudyAt ?? -STUDY_EVERY);
  return since >= STUDY_EVERY ? { ready: true, inActions: 0 } : { ready: false, inActions: STUDY_EVERY - since };
}

export type StudyAnswer =
  | { error: "TOO_FAST"; readLeftMs: number } | { error: "BAD_OPTION" } | { error: "EXPIRED" }
  | { correct: boolean; rightIndex: number; explanation: string; quote: string };
export function checkStudy(s: OpenStudy, index: unknown, now: number): StudyAnswer {
  if (now - s.openedAt > STUDY_TTL_MS) return { error: "EXPIRED" };
  const left = s.openedAt + s.minReadMs - now;
  if (left > 0) return { error: "TOO_FAST", readLeftMs: left };
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= s.options.length) return { error: "BAD_OPTION" };
  return { correct: i === s.correct, rightIndex: s.correct, explanation: s.explanation, quote: s.quote };
}

/** Stable short id for log lines without exposing anything. */
export const studyTag = (s: OpenStudy) => createHash("sha256").update(s.id).digest("hex").slice(0, 6);
