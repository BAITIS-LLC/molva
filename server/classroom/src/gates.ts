/**
 * P-2 — checkpoint gates between stages (pilot UE).
 * A gate caps a section: after finishing its lessons the student submits gate
 * work; lessons of LATER sections stay locked until the submission is
 * accepted. Review outcomes: "accepted" (unlock) or "returned" — status
 * «на исправлении» with the teacher's note. Resubmission creates a new
 * submission per gate, optionally scoped to one участок (`partId`).
 */
import type { Course, CourseStore, CourseSection } from "./courses";
import type { SubmissionRequirements } from "./artifacts";

export interface Gate {
  id: string;
  courseId: string;
  /** The section this gate caps. Later sections are locked until accepted. */
  afterSectionId: string;
  title: string;
  /** P-4: required attachment kinds for a submission at this gate. */
  requires: SubmissionRequirements;
}

export type GateSubmissionStatus = "pending" | "accepted" | "returned";

export interface GateSubmission {
  id: string;
  gateId: string;
  userId: string;
  /** Optional участок: resubmit only the flagged part. */
  partId?: string;
  artifactUri: string;
  status: GateSubmissionStatus;
  /** Замечание — teacher's note when returned (status «на исправлении»). */
  note?: string;
  /** P-4: uploaded artifact ids attached to this submission. */
  artifactIds: string[];
  submittedAt: number;
  reviewedAt?: number;
}

export interface GateStore {
  putGate(g: Gate): void;
  gateById(id: string): Gate | undefined;
  gatesOf(courseId: string): Gate[];
  putSubmission(s: GateSubmission): void;
  updateSubmission(s: GateSubmission): void;
  submissionsOf(gateId: string): GateSubmission[];
  latestSubmission(gateId: string, userId: string): GateSubmission | undefined;
  submissionById(id: string): GateSubmission | undefined;
}

export function memGateStore(): GateStore {
  const gates: Gate[] = [];
  const subs = new Map<string, GateSubmission>();
  return {
    putGate: (g) => void gates.push(g),
    gateById: (id) => gates.find((g) => g.id === id),
    gatesOf: (c) => gates.filter((g) => g.courseId === c),
    putSubmission: (s) => void subs.set(s.id, s),
    updateSubmission: (s) => void subs.set(s.id, s),
    submissionsOf: (g) => [...subs.values()].filter((s) => s.gateId === g),
    latestSubmission: (g, u) =>
      [...subs.values()].filter((s) => s.gateId === g && s.userId === u).sort((a, b) => b.submittedAt - a.submittedAt)[0],
    submissionById: (id) => subs.get(id),
  };
}

const uuid = () => crypto.randomUUID();

export function addGate(
  gs: GateStore,
  c: Course,
  afterSectionId: string,
  title: string,
  requires: SubmissionRequirements = {},
): Gate {
  if (!c.sections.some((s) => s.id === afterSectionId)) throw new Error("NO_SECTION");
  const g: Gate = { id: uuid(), courseId: c.id, afterSectionId, title, requires };
  gs.putGate(g);
  return g;
}

export function submitGate(
  gs: GateStore,
  gateId: string,
  userId: string,
  artifactUri: string,
  partId?: string,
  artifactIds: string[] = [],
): GateSubmission {
  const s: GateSubmission = {
    id: uuid(), gateId, userId, artifactUri, artifactIds, status: "pending", submittedAt: Date.now(),
    ...(partId !== undefined ? { partId } : {}),
  };
  gs.putSubmission(s);
  return s;
}

/** accept → unlock; return → «на исправлении» with note (note required on return). */
export function reviewGate(gs: GateStore, s: GateSubmission, accept: boolean, note?: string): GateSubmission {
  if (!accept && !note) throw new Error("NOTE_REQUIRED");
  s.status = accept ? "accepted" : "returned";
  if (note !== undefined) s.note = note; else delete s.note;
  s.reviewedAt = Date.now();
  gs.updateSubmission(s);
  return s;
}

/** A section is open iff every gate capping an EARLIER section has an accepted submission for this user. */
export function sectionLocked(
  gs: GateStore,
  c: Course,
  section: CourseSection,
  userId: string,
): boolean {
  return gs.gatesOf(c.id).some((g) => {
    const gateSec = c.sections.find((s) => s.id === g.afterSectionId);
    if (!gateSec || gateSec.ordinal >= section.ordinal) return false;
    return gs.latestSubmission(g.id, userId)?.status !== "accepted";
  });
}

/** Lesson locked iff its section is locked; lessons without a section are never locked. */
export function isLessonLocked(
  gs: GateStore,
  c: Course,
  lessonId: string,
  userId: string,
): boolean {
  const l = c.lessons.find((x) => x.id === lessonId);
  if (!l?.sectionId) return false;
  const sec = c.sections.find((s) => s.id === l.sectionId);
  return sec ? sectionLocked(gs, c, sec, userId) : false;
}
