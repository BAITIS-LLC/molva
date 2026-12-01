/**
 * V-4 «Автоназначение курсов класса» (очередь 10, реш. 247).
 *
 * Courses the school assigns to a class are the student's courses — no manual
 * «Enroll». Enrollment rows are materialised lazily and idempotently on every
 * authenticated request of a roster student, so every existing membership
 * check (`enrollmentsOf`) sees class courses without changes, and a course
 * added to the class later reaches students on their next request.
 * Removing a course from the class never deletes an enrollment — the
 * student's progress is kept.
 */
import { enroll, type CourseStore } from "./courses";
import type { SchoolStore } from "./schools";
import type { Region } from "./store";

/** Enrol a roster student into every published course of their class. Returns ids newly enrolled. */
export function syncClassEnrollments(schools: SchoolStore, courses: CourseStore, userId: string, region: Region): string[] {
  const st = schools.schoolStudentByUserId(userId);
  if (!st?.classId) return [];
  const g = schools.classGroupById(st.classId);
  if (!g) return [];
  const added: string[] = [];
  for (const cid of g.courseIds) {
    const c = courses.courseById(cid);
    if (!c || c.status !== "published" || courses.enrollmentOf(userId, cid)) continue;
    enroll(courses, userId, cid, region);
    added.push(cid);
  }
  return added;
}

/**
 * Validate a new course list for a class: unique ids, ≤50, every id a
 * published course (a school may assign its own teachers' courses or any
 * published catalog course). Returns the error code or the clean id list.
 */
export function checkClassCourses(courseIds: unknown, courses: CourseStore):
  { error: "BAD_COURSES" | "COURSE_NOT_PUBLISHED" } | { ids: string[] } {
  if (!Array.isArray(courseIds) || courseIds.length > 50 || courseIds.some((x) => typeof x !== "string")) return { error: "BAD_COURSES" };
  const ids = [...new Set(courseIds as string[])];
  for (const id of ids) if (courses.courseById(id)?.status !== "published") return { error: "COURSE_NOT_PUBLISHED" };
  return { ids };
}
