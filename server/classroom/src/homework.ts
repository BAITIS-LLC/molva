// homework.ts — V-11 «Домашка» (spec docs/design/game/RAID-HOMEWORK.md).
//
// The class teacher assigns tasks with a due date (a calendar day in the
// school's time zone) and an optional battle-item reward (items.ts):
//  - lesson / quiz / review — credited AUTOMATICALLY from server facts recorded
//    after the assignment was issued (progress rows, xp review_done events);
//  - custom — the student answers in text (≤ 4000 chars), the teacher accepts
//    or returns it with a comment; a returned answer can be resubmitted.
// Rules: no punishments, no public lists. «Late» is visible to the teacher
// only; a late submission is never hidden or refused. Answers are seen only by
// their author and the teacher(s) of the author's class. Rewards are granted
// exactly once per (student, assignment) — grantItem sourceId "hw:<id>".

import type { ItemKind } from "./items";
import type { Progress } from "./progress";

export const HW_KINDS = ["lesson", "quiz", "review", "custom"] as const;
export type HwKind = (typeof HW_KINDS)[number];
export const HW_TEXT_MAX = 4000;
export const HW_RETENTION_MS = 365 * 24 * 3600 * 1000; // one school year

export interface Assignment {
  id: string; schoolId: string; classId: string; createdByUserId: string;
  kind: HwKind; title: string;
  courseId: string | null; lessonId: string | null; // lesson / quiz
  cards: number | null;                              // review: how many reviews
  text: string | null;                               // custom: the task text
  dueAt: string;                                     // YYYY-MM-DD, school time zone
  reward: ItemKind | null;
  createdAt: number;
}
export type SubmissionStatus = "submitted" | "accepted" | "returned";
export interface HwSubmission {
  id: string; assignmentId: string; userId: string;
  text: string; status: SubmissionStatus; flagged: boolean;
  teacherComment: string | null;
  submittedAt: number; reviewedAt: number | null;
}

export interface HomeworkStore {
  putAssignment(a: Assignment): void;
  assignmentById(id: string): Assignment | undefined;
  assignmentsOfClass(classId: string): Assignment[];
  removeAssignment(id: string): void;
  putSubmission(s: HwSubmission): void;
  submissionOf(assignmentId: string, userId: string): HwSubmission | undefined;
  submissionsOf(assignmentId: string): HwSubmission[];
  purge(now: number): number;
}

export function memHomeworkStore(): HomeworkStore {
  const as = new Map<string, Assignment>();
  const subs = new Map<string, HwSubmission>(); // key assignmentId:userId
  return {
    putAssignment: (a) => void as.set(a.id, a),
    assignmentById: (id) => as.get(id),
    assignmentsOfClass: (c) => [...as.values()].filter((a) => a.classId === c).sort((x, y) => x.dueAt.localeCompare(y.dueAt) || x.createdAt - y.createdAt),
    removeAssignment: (id) => {
      as.delete(id);
      for (const [k, s] of subs) if (s.assignmentId === id) subs.delete(k);
    },
    putSubmission: (s) => void subs.set(`${s.assignmentId}:${s.userId}`, s),
    submissionOf: (a, u) => subs.get(`${a}:${u}`),
    submissionsOf: (a) => [...subs.values()].filter((s) => s.assignmentId === a),
    purge: (now) => {
      let n = 0;
      for (const [k, s] of subs) if (s.submittedAt < now - HW_RETENTION_MS) { subs.delete(k); n++; }
      return n;
    },
  };
}

export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Validate the teacher's input; returns the normalized fields or an error code. */
export function checkAssignment(b: Record<string, unknown>, classCourseIds: string[], lessonOf: (courseId: string, lessonId: string) => boolean):
  { ok: Omit<Assignment, "id" | "schoolId" | "classId" | "createdByUserId" | "createdAt"> } | { error: string } {
  const kind = b.kind as HwKind;
  if (!HW_KINDS.includes(kind)) return { error: "BAD_KIND" };
  const title = String(b.title ?? "").trim().slice(0, 120);
  if (!isDay(b.dueAt)) return { error: "BAD_DUE" };
  const reward = b.reward === null || b.reward === undefined || b.reward === "" ? null : String(b.reward);
  if (reward !== null && !["potion", "shield", "insight"].includes(reward)) return { error: "BAD_REWARD" };
  let courseId: string | null = null, lessonId: string | null = null, cards: number | null = null, text: string | null = null;
  if (kind === "lesson" || kind === "quiz") {
    courseId = String(b.courseId ?? ""); lessonId = String(b.lessonId ?? "");
    if (!classCourseIds.includes(courseId) || !lessonOf(courseId, lessonId)) return { error: "BAD_LESSON" };
  } else {
    // the course whose boss this prepares for (items are per course); default: the class's first course
    courseId = classCourseIds.includes(String(b.courseId ?? "")) ? String(b.courseId) : (classCourseIds[0] ?? null);
  }
  if (kind === "review") {
    cards = Number(b.cards);
    if (!Number.isInteger(cards) || cards < 1 || cards > 50) return { error: "BAD_CARDS" };
  } else if (kind === "custom") {
    text = String(b.text ?? "").trim().slice(0, HW_TEXT_MAX);
    if (!text) return { error: "BAD_TEXT" };
  }
  if (!title && kind === "custom") return { error: "BAD_TITLE" };
  return { ok: { kind, title, courseId, lessonId, cards, text, dueAt: b.dueAt as string, reward: reward as ItemKind | null } };
}

export interface Facts {
  progressOf(userId: string, lessonId: string): Progress | undefined;
  /** review_done xp event timestamps; with courseId — only reviews of that course's cards */
  reviewTimes(userId: string, courseId?: string): number[];
}

/** When (if at all) the student completed the assignment — from facts only. */
export function doneAt(a: Assignment, userId: string, facts: Facts, sub: HwSubmission | undefined): number | null {
  if (a.kind === "custom") return sub?.status === "accepted" ? sub.reviewedAt ?? sub.submittedAt : null;
  if (a.kind === "review") {
    // counted per course: a «review 10 cards» task for maths is not done by science cards
    const t = facts.reviewTimes(userId, a.courseId ?? undefined).filter((x) => x >= a.createdAt).sort((x, y) => x - y);
    return t.length >= (a.cards ?? 1) ? t[(a.cards ?? 1) - 1]! : null;
  }
  const p = facts.progressOf(userId, a.lessonId ?? "");
  if (!p || p.updatedAt < a.createdAt) return null;
  if (a.kind === "lesson") return ["watched", "passed"].includes(p.state) ? p.updatedAt : null;
  return p.state === "passed" && p.quizScore !== null ? p.updatedAt : null; // quiz: the server-scored pass
}

export type HwStatus = "todo" | "submitted" | "returned" | "done";
export function statusOf(a: Assignment, userId: string, facts: Facts, sub: HwSubmission | undefined): { status: HwStatus; doneAt: number | null } {
  const d = doneAt(a, userId, facts, sub);
  if (d !== null) return { status: "done", doneAt: d };
  if (a.kind === "custom" && sub) return { status: sub.status === "returned" ? "returned" : "submitted", doneAt: null };
  return { status: "todo", doneAt: null };
}
