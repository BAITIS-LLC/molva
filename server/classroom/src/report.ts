import type { CourseStore } from "./courses";
import type { ProgressStore } from "./progress";
import type { Store } from "./store";

/**
 * R-3 learning report (реш. 246 — was "parent report"): the learner's own
 * view — which courses they're enrolled in, lessons done, time watched
 * (Σ positionSec), quiz passes, and badges. Self-only: `requesterId` must
 * equal `userId`; there is no third-party view of a learner's record.
 */
export interface CourseReport {
  courseId: string;
  title: string;
  lessonsDone: number;
  lessonsTotal: number;
  timeSec: number;
  quizzesPassed: number;
}

export interface LearnerReport {
  learner: { id: string; displayName: string };
  generatedAt: number;
  courses: CourseReport[];
  totals: {
    coursesEnrolled: number;
    lessonsDone: number;
    timeSec: number;
    quizzesPassed: number;
    badges: string[];
  };
}

export function learnerReport(
  store: Store,
  courses: CourseStore,
  progress: ProgressStore,
  requesterId: string,
  userId: string,
): LearnerReport {
  const u = store.userById(userId);
  if (!u) throw new Error("NOT_FOUND");
  if (requesterId !== userId) throw new Error("FORBIDDEN"); // self-only — no parent/guardian access exists anymore

  const rows: CourseReport[] = courses
    .enrollmentsOf(userId)
    .map((e) => {
      const c = courses.courseById(e.courseId);
      if (!c) return null;
      const ps = progress.byCourse(userId, e.courseId);
      return {
        courseId: c.id,
        title: c.title,
        lessonsDone: ps.filter((p) => p.state === "watched" || p.state === "passed").length,
        lessonsTotal: c.lessons.length,
        timeSec: ps.reduce((s, p) => s + p.positionSec, 0),
        quizzesPassed: ps.filter((p) => p.quizScore !== null && p.quizScore >= 0.7).length,
      };
    })
    .filter((r): r is CourseReport => r !== null);

  return {
    learner: { id: u.id, displayName: u.displayName },
    generatedAt: Date.now(),
    courses: rows,
    totals: {
      coursesEnrolled: rows.length,
      lessonsDone: rows.reduce((s, r) => s + r.lessonsDone, 0),
      timeSec: rows.reduce((s, r) => s + r.timeSec, 0),
      quizzesPassed: rows.reduce((s, r) => s + r.quizzesPassed, 0),
      badges: progress.badges(userId).map((b) => b.kind),
    },
  };
}
