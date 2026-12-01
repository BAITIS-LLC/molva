/**
 * P-3 — exam with critical criteria (pilot UE).
 * Final result = sum ≥ passScore AND every `critical` criterion satisfied.
 * A critical criterion is satisfied iff its score ≥ `minPass` (default = max) —
 * «критическая ошибка» returns the work regardless of the total.
 */
import type { Course } from "./courses";

export interface ExamCriterion {
  id: string;
  label: string;
  max: number;
  /** Failing this criterion fails the whole attempt regardless of the sum. */
  critical?: boolean;
  /** Minimum passing score for a critical criterion; default = max. */
  minPass?: number;
}

export interface Exam {
  id: string;
  courseId: string;
  ownerUserId: string;
  title: string;
  criteria: ExamCriterion[];
  /** Sum threshold, e.g. 70 of 100. */
  passScore: number;
  createdAt: number;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  userId: string;
  /** criterionId → points (clamped to [0, max]). */
  scores: Record<string, number>;
  total: number;
  /** Critical criteria that fell below their minimum — non-empty ⇒ failed. */
  criticalFailed: string[];
  passed: boolean;
  gradedAt: number;
}

export interface ExamStore {
  putExam(e: Exam): void;
  examById(id: string): Exam | undefined;
  examsOf(courseId: string): Exam[];
  putAttempt(a: ExamAttempt): void;
  attemptsOf(examId: string): ExamAttempt[];
  latestAttempt(examId: string, userId: string): ExamAttempt | undefined;
}

export function memExamStore(): ExamStore {
  const exams = new Map<string, Exam>();
  const attempts: ExamAttempt[] = [];
  return {
    putExam: (e) => void exams.set(e.id, e),
    examById: (id) => exams.get(id),
    examsOf: (c) => [...exams.values()].filter((e) => e.courseId === c),
    putAttempt: (a) => void attempts.push(a),
    attemptsOf: (e) => attempts.filter((a) => a.examId === e),
    latestAttempt: (e, u) =>
      attempts.filter((a) => a.examId === e && a.userId === u).sort((a, b) => b.gradedAt - a.gradedAt)[0],
  };
}

const uuid = () => crypto.randomUUID();

export function createExam(
  es: ExamStore,
  ownerUserId: string,
  courseId: string,
  i: { title: string; criteria: ExamCriterion[]; passScore: number },
): Exam {
  if (!i.criteria.length) throw new Error("NO_RUBRIC");
  if (i.passScore <= 0) throw new Error("BAD_THRESHOLD");
  const e: Exam = {
    id: uuid(), courseId, ownerUserId, title: i.title,
    criteria: i.criteria, passScore: i.passScore, createdAt: Date.now(),
  };
  es.putExam(e);
  return e;
}

/**
 * Grade an attempt: each score clamps to [0, max]; passed iff
 * total ≥ passScore AND no critical criterion is below its minPass.
 */
export function gradeExam(es: ExamStore, exam: Exam, userId: string, scores: Record<string, number>): ExamAttempt {
  const clamped: Record<string, number> = {};
  let total = 0;
  const criticalFailed: string[] = [];
  for (const c of exam.criteria) {
    const v = Math.max(0, Math.min(c.max, scores[c.id] ?? 0));
    clamped[c.id] = v;
    total += v;
    if (c.critical && v < (c.minPass ?? c.max)) criticalFailed.push(c.id);
  }
  const a: ExamAttempt = {
    id: uuid(), examId: exam.id, userId, scores: clamped, total,
    criticalFailed, passed: total >= exam.passScore && criticalFailed.length === 0,
    gradedAt: Date.now(),
  };
  es.putAttempt(a);
  return a;
}
