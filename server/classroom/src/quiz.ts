/**
 * Server-graded question sessions for every multiple-choice activity outside
 * the raid (Camp drills, boss rehearsal, 60-second sprint, constellation
 * stars and test-out, duels, mission guardians).
 *
 * Before: the client received the answer keys, graded itself and sent a score
 * (or answers plus its own timing), and the server rewarded that number.
 * Now: the client gets questions without keys, sends one answer at a time,
 * learns the right answer only after answering, and the score, speed and
 * combo are computed here from what the server saw.
 */
import { randomBytes } from "node:crypto";

export type QuizKind = "drill" | "boss_shadow" | "sprint" | "constellation_boost" | "constellation_test_out" | "duel" | "guardian" | "mistake_boss" | "internship_defense";
export const QUIZ_KINDS: QuizKind[] = ["drill", "boss_shadow", "sprint", "constellation_boost", "constellation_test_out", "duel", "guardian", "mistake_boss", "internship_defense"];

export interface QuizItem { id: string; prompt: string; options: string[]; correctIndex: number; explanation?: string }
/** A question as this session shows it: options in a per-session order (shown index → original index). */
interface SessionItem extends QuizItem { perm: number[] }
export interface QuizAnswer { questionId: string; chosen: number; correct: boolean; ms: number }
export interface QuizSession {
  id: string; userId: string; kind: QuizKind; ref: string; courseId: string;
  items: SessionItem[]; answers: QuizAnswer[];
  startedAt: number; lastAt: number; finishedAt: number | null;
  /** set when finished: did the attempt reach its goal (pass the test-out, beat the guardian)? */
  passed: boolean | null;
}

export const SESSION_TTL_MS = 2 * 3600_000;
export const MAX_OPEN_PER_USER = 20;
/** finished sessions kept per learner (for retry cooldowns) */
export const MAX_KEPT_FINISHED = 50;
/** Faster than this per answer is not a human reading the question. */
export const MIN_ANSWER_MS = 400;

/** Kinds that gate something (test-out, guardian, internship defense). Their attempts are counted:
 *  they are never evicted by other sessions, and an abandoned attempt with answers counts as failed. */
export const EXAM_KINDS: ReadonlySet<QuizKind> = new Set<QuizKind>(["constellation_test_out", "guardian", "internship_defense"]);

export interface QuizStore { put(s: QuizSession): void; get(id: string): QuizSession | undefined; ofUser(userId: string): QuizSession[]; drop(id: string): void }
export const memQuizStore = (): QuizStore => {
  const m = new Map<string, QuizSession>();
  const byUser = new Map<string, Set<string>>(); // per-learner index: no scan over everyone's sessions
  return {
    put: (s) => { m.set(s.id, s); (byUser.get(s.userId) ?? byUser.set(s.userId, new Set()).get(s.userId)!).add(s.id); },
    get: (id) => m.get(id),
    ofUser: (u) => [...(byUser.get(u) ?? [])].map((id) => m.get(id)!).filter(Boolean),
    drop: (id) => {
      const s = m.get(id); if (!s) return;
      m.delete(id);
      const set = byUser.get(s.userId); set?.delete(id); if (set && !set.size) byUser.delete(s.userId);
    },
  };
};

/** What the learner gets before answering: no key, options in this session's order. */
export const publicQuestions = (s: QuizSession) => s.items.map(({ id, prompt, options, perm }) => ({ id, prompt, options: perm.map((o) => options[o]!) }));

/** Options are reshuffled every session, so a key copied from a friend or a past try ("it's B") is useless. */
function permutation(n: number): number[] {
  const p = [...Array(n).keys()];
  const r = randomBytes(Math.max(1, n));
  for (let i = n - 1; i > 0; i--) { const j = r[i]! % (i + 1); [p[i], p[j]] = [p[j]!, p[i]!]; }
  return p;
}

export function startSession(store: QuizStore, input: { userId: string; kind: QuizKind; ref: string; courseId: string; items: QuizItem[] }, now = Date.now()): QuizSession {
  // housekeeping: expired sessions go, and a learner cannot hoard open ones
  const mine = store.ofUser(input.userId).sort((a, b) => a.startedAt - b.startedAt);
  for (const s of mine) if (now - s.startedAt > SESSION_TTL_MS) store.drop(s.id);
  // exam sessions are left out of both limits: dropping them would erase an attempt (and its retry wait)
  const open = store.ofUser(input.userId).filter((s) => s.finishedAt === null && !EXAM_KINDS.has(s.kind)).sort((a, b) => a.startedAt - b.startedAt);
  for (const s of open.slice(0, Math.max(0, open.length - MAX_OPEN_PER_USER + 1))) store.drop(s.id);
  const done = store.ofUser(input.userId).filter((s) => s.finishedAt !== null && !EXAM_KINDS.has(s.kind)).sort((a, b) => a.finishedAt! - b.finishedAt!);
  for (const s of done.slice(0, Math.max(0, done.length - MAX_KEPT_FINISHED))) store.drop(s.id);
  const items = input.items.map((i) => ({ ...i, perm: permutation(i.options.length) }));
  const s: QuizSession = { id: randomBytes(12).toString("hex"), ...input, items, answers: [], startedAt: now, lastAt: now, finishedAt: null, passed: null };
  store.put(s);
  return s;
}

export type AnswerOutcome =
  | { error: "SESSION_FINISHED" | "NO_SUCH_QUESTION" | "ALREADY_ANSWERED" | "BAD_OPTION" }
  | { correct: boolean; correctIndex: number; explanation: string | null; answered: number; total: number };

/** Grade one answer. The right option is revealed only now, after the learner chose. */
export function answerQuestion(s: QuizSession, questionId: string, chosen: number, now = Date.now()): AnswerOutcome {
  if (s.finishedAt !== null) return { error: "SESSION_FINISHED" };
  const item = s.items.find((i) => i.id === questionId);
  if (!item) return { error: "NO_SUCH_QUESTION" };
  if (s.answers.some((a) => a.questionId === questionId)) return { error: "ALREADY_ANSWERED" };
  if (!Number.isInteger(chosen) || chosen < 0 || chosen >= item.options.length) return { error: "BAD_OPTION" };
  const original = item.perm[chosen]!;
  const correct = original === item.correctIndex;
  s.answers.push({ questionId, chosen: original, correct, ms: Math.max(0, now - s.lastAt) });
  s.lastAt = now;
  // the right option, in the order this learner sees
  return { correct, correctIndex: item.perm.indexOf(item.correctIndex), explanation: item.explanation ?? null, answered: s.answers.length, total: s.items.length };
}

export interface QuizStats { total: number; answered: number; correct: number; scorePct: number; avgResponseSec: number; comboMax: number; tooFast: number; elapsedSec: number; counted: number[] }

/** Score from what the server saw: unanswered questions count as wrong; answers faster than a human can read do not count. */
export function sessionStats(s: QuizSession): QuizStats {
  let combo = 0, comboMax = 0, correct = 0, tooFast = 0;
  for (const a of s.answers) {
    const counts = a.correct && a.ms >= MIN_ANSWER_MS;
    if (a.correct && a.ms < MIN_ANSWER_MS) tooFast++;
    if (counts) { correct++; combo++; comboMax = Math.max(comboMax, combo); } else combo = 0;
  }
  const total = s.items.length;
  const avgMs = s.answers.length ? s.answers.reduce((x, a) => x + a.ms, 0) / s.answers.length : 0;
  return {
    total, answered: s.answers.length, correct,
    scorePct: total ? Math.round((100 * correct) / total) : 0,
    avgResponseSec: Math.round(avgMs / 100) / 10,
    comboMax, tooFast,
    elapsedSec: Math.round(((s.finishedAt ?? s.lastAt) - s.startedAt) / 100) / 10,
    // original option indices in item order, for engines that grade an answer array;
    // -1 = not answered, and a too-fast right answer is -1 as well (it does not count)
    counted: s.items.map((i) => {
      const a = s.answers.find((x) => x.questionId === i.id);
      return !a || (a.correct && a.ms < MIN_ANSWER_MS) ? -1 : a.chosen;
    }),
  };
}

/** Close the session; the score is fixed from here on. */
export function finishSession(s: QuizSession, now = Date.now()): QuizStats | { error: "SESSION_FINISHED" } {
  if (s.finishedAt !== null) return { error: "SESSION_FINISHED" };
  s.finishedAt = now;
  return sessionStats(s);
}

/** One exam attempt at a time: an earlier unfinished attempt at the same exam is closed before a new one
 *  starts — as FAILED if anything was answered (otherwise "peek, abandon, start clean" would skip the
 *  retry wait), or simply removed if nothing was. Returns how many attempts were counted as failed. */
export function forfeitOpenExam(store: QuizStore, userId: string, kind: QuizKind, ref: string, now = Date.now()): number {
  let failed = 0;
  for (const s of store.ofUser(userId)) {
    if (s.kind !== kind || s.ref !== ref || s.finishedAt !== null) continue;
    if (!s.answers.length) { store.drop(s.id); continue; }
    s.finishedAt = now; s.passed = false; store.put(s); failed++;
  }
  return failed;
}

/** After a failed test-out or guardian fight the learner waits a little before the next try. */
export const RETRY_COOLDOWN_MS = 5 * 60_000;
export function cooldownLeftMs(store: QuizStore, userId: string, kind: QuizKind, ref: string, now = Date.now()): number {
  const last = store.ofUser(userId).filter((s) => s.kind === kind && s.ref === ref && s.finishedAt !== null).sort((a, b) => b.finishedAt! - a.finishedAt!)[0];
  if (!last || last.passed !== false) return 0;
  return Math.max(0, last.finishedAt! + RETRY_COOLDOWN_MS - now);
}
