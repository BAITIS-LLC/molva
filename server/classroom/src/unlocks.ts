/**
 * Feature pacing: complex mechanics open as the learner progresses, so a new
 * learner is not dropped into nine systems at once.
 *  - pets: after the first finished lesson (they grow from reviews of what you learnt)
 *  - alchemy (mnemonics, spell slots, two currencies): from the middle of a course
 * This is pacing, not security: nothing breaks if a curious learner opens a
 * screen early — the UI shows the lock and the way to open it.
 */
import type { CourseStore } from "./courses";
import type { ProgressStore } from "./progress";

export const ALCHEMY_AT = 0.5;

export interface CourseProgress { courseId: string; title: string; done: number; total: number }
export interface FeatureState { unlocked: boolean; reason: string; progress?: CourseProgress & { need: number } }

export function courseProgressOf(userId: string, courses: CourseStore, progress: ProgressStore): CourseProgress[] {
  return courses.enrollmentsOf(userId).flatMap((e) => {
    const c = courses.courseById(e.courseId);
    if (!c || !c.lessons.length) return [];
    const finished = new Set(progress.byCourse(userId, c.id).filter((p) => p.state === "watched" || p.state === "passed").map((p) => p.lessonId));
    return [{ courseId: c.id, title: c.title, done: c.lessons.filter((l) => finished.has(l.id)).length, total: c.lessons.length }];
  });
}

export function featureUnlocks(userId: string, courses: CourseStore, progress: ProgressStore): Record<"pets" | "alchemy" | "missions", FeatureState> {
  const cps = courseProgressOf(userId, courses, progress);
  const best = [...cps].sort((a, b) => b.done / b.total - a.done / a.total)[0];
  const anyDone = cps.some((c) => c.done > 0);
  const need = best ? Math.ceil(best.total * ALCHEMY_AT) : 0;
  return {
    pets: anyDone
      ? { unlocked: true, reason: "" }
      : { unlocked: false, reason: "Пройдите первый урок, чтобы познакомиться с питомцами.", ...(best ? { progress: { ...best, need: 1 } } : {}) },
    alchemy: best && best.done >= need
      ? { unlocked: true, reason: "" }
      : { unlocked: false, reason: "Алхимия откроется в середине курса.", ...(best ? { progress: { ...best, need } } : {}) },
    missions: { unlocked: true, reason: "" },
  };
}
