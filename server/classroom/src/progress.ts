import { uuid } from "./auth";
import type { Enrollment } from "./courses";
import type { MomentAnswer } from "./player";

export type LessonState = "started" | "watched" | "passed" | "skipped";
export interface Progress {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  state: LessonState;
  quizScore: number | null; // 0..1 for quiz results
  positionSec: number; // resume position for the player
  updatedAt: number;
}
export interface Badge {
  id: string;
  userId: string;
  kind: "first_enrollment" | "first_pass" | "course_complete" | "streak_7";
  courseId: string | null;
  earnedAt: number;
}

export interface ProgressStore {
  put(p: Progress): void;
  get(userId: string, lessonId: string): Progress | undefined;
  byCourse(userId: string, courseId: string): Progress[];
  all(userId: string): Progress[];
  addBadge(b: Badge): void;
  badges(userId: string): Badge[];
  hasBadge(userId: string, kind: Badge["kind"], courseId: string | null): boolean;
  /** V-6 answers to in-video moments (one row per user × lesson × moment) */
  putMoment(a: MomentAnswer): void;
  momentsOf(userId: string, lessonId: string): MomentAnswer[];
}

export function memProgressStore(): ProgressStore {
  const m = new Map<string, Progress>();
  const badges: Badge[] = [];
  const moments = new Map<string, MomentAnswer>();
  const key = (u: string, l: string) => `${u}:${l}`;
  return {
    putMoment: (a) => { moments.set(`${a.userId}:${a.lessonId}:${a.momentId}`, a); },
    momentsOf: (u, l) => [...moments.values()].filter((a) => a.userId === u && a.lessonId === l),
    put: (p) => { m.set(key(p.userId, p.lessonId), p); },
    get: (u, l) => m.get(key(u, l)),
    byCourse: (u, c) => [...m.values()].filter((p) => p.userId === u && p.courseId === c),
    all: (u) => [...m.values()].filter((p) => p.userId === u),
    addBadge: (b) => badges.push(b),
    badges: (u) => badges.filter((b) => b.userId === u),
    hasBadge: (u, kind, c) => badges.some((b) => b.userId === u && b.kind === kind && b.courseId === c),
  };
}

const award = (ps: ProgressStore, userId: string, kind: Badge["kind"], courseId: string | null): void => {
  if (ps.hasBadge(userId, kind, courseId)) return;
  ps.addBadge({ id: uuid(), userId, kind, courseId, earnedAt: Date.now() });
};

/** Upsert lesson progress; awards milestone badges. courseLessonCount comes from the published course. */
export function recordProgress(
  ps: ProgressStore,
  input: { userId: string; courseId: string; lessonId: string; state: LessonState; quizScore?: number; positionSec?: number; courseLessonCount: number },
): Progress {
  const cur = ps.get(input.userId, input.lessonId);
  const p: Progress = {
    id: cur?.id ?? uuid(), userId: input.userId, courseId: input.courseId, lessonId: input.lessonId,
    state: input.state, quizScore: input.quizScore ?? cur?.quizScore ?? null,
    positionSec: input.positionSec ?? cur?.positionSec ?? 0, updatedAt: Date.now(),
  };
  ps.put(p);
  if (input.state === "passed") award(ps, input.userId, "first_pass", null);
  const done = ps.byCourse(input.userId, input.courseId).filter((x) => x.state === "passed" || x.state === "skipped").length;
  if (done >= input.courseLessonCount && input.courseLessonCount > 0)
    award(ps, input.userId, "course_complete", input.courseId);
  return p;
}

/** Award on enrollment (called from enroll route). */
export function awardEnrollment(ps: ProgressStore, userId: string): void {
  award(ps, userId, "first_enrollment", null);
}

/** Student dashboard aggregate: courses in progress, per-course %, badges, resume hints. */
export function dashboard(ps: ProgressStore, enrollments: Enrollment[], courseMeta: (id: string) => { title: string; lessonCount: number } | undefined, userId: string) {
  const courses = enrollments.map((e) => {
    const meta = courseMeta(e.courseId);
    const rows = ps.byCourse(userId, e.courseId);
    const done = rows.filter((p) => p.state === "passed" || p.state === "skipped").length;
    const resume = rows.filter((p) => p.state === "started" && p.positionSec > 0).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
    return {
      courseId: e.courseId, title: meta?.title ?? e.courseId,
      completed: done, total: meta?.lessonCount ?? 0,
      pct: meta && meta.lessonCount > 0 ? Math.round((done / meta.lessonCount) * 100) : 0,
      resumeLessonId: resume?.lessonId ?? null, resumePositionSec: resume?.positionSec ?? 0,
    };
  });
  return { courses, badges: ps.badges(userId) };
}
