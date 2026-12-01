/**
 * UP-3 — impact analysis → ReviewPack (ADR-UP D4/D5).
 * Signals map to affected lessons/sections/glossary terms with a severity;
 * the result is a draft pack of pending items for the teacher. Nothing is
 * applied automatically — accepting/editing is UP-4.
 */
import type { CourseStore, Course } from "./courses";
import type { TrackedStore, TrackedObject } from "./tracked";
import type { SignalStore, Signal } from "./signals";
import { uuid } from "./auth";

export type Severity = "critical" | "important" | "optional";
export interface ReviewTarget { kind: "lesson" | "section" | "glossary" | "quiz"; id: string; note: string }
export interface ReviewItem {
  id: string;
  packId: string;
  signalId: string;
  targets: ReviewTarget[];
  severity: Severity;
  patch: { summary: string; detail?: string };
  status: "pending" | "accepted" | "rejected" | "edited";
}
export interface ReviewPack {
  id: string;
  courseId: string;
  period: string; // "2026-10"
  createdAt: number;
  items: ReviewItem[];
}

export interface ReviewPackStore {
  putPack(p: ReviewPack): void;
  packById(id: string): ReviewPack | undefined;
  packsOf(courseId: string): ReviewPack[];
  updatePack(p: ReviewPack): void;
}
export function memReviewPackStore(): ReviewPackStore {
  const packs = new Map<string, ReviewPack>();
  return {
    putPack: (p) => void packs.set(p.id, p),
    packById: (id) => packs.get(id),
    packsOf: (cid) => [...packs.values()].filter((p) => p.courseId === cid)
      .sort((a, b) => b.createdAt - a.createdAt),
    updatePack: (p) => void packs.set(p.id, p),
  };
}

const SEVERITY: Record<Signal["type"], Severity> = {
  shutdown: "critical", license_change: "critical",
  new_version: "important", deprecation: "important",
  new_tool: "optional", trend: "optional",
};

function patchFor(sig: Signal, obj: TrackedObject, nTargets: number): ReviewItem["patch"] {
  switch (sig.type) {
    case "shutdown": return {
      summary: `Replace ${obj.name} in ${nTargets} target(s): service is gone.`,
      detail: `Signal: ${sig.summary}. Rewrites needed — no auto-edit.`,
    };
    case "license_change": return {
      summary: `Review license of ${obj.name} and swap if the new terms conflict.`,
      detail: `Signal: ${sig.summary}.`,
    };
    case "new_version": return {
      summary: `Update ${obj.name} content${obj.version ? ` (teaches ${obj.version})` : ""} in ${nTargets} target(s); draft a "what's new" note.`,
      detail: `Signal: ${sig.summary}. Re-render only the changed chapters.`,
    };
    case "deprecation": return {
      summary: `Mark ${obj.name} usages deprecated; point to the successor.`,
      detail: `Signal: ${sig.summary}.`,
    };
    default: return {
      summary: `Optional: mention ${obj.name} ${sig.type === "new_tool" ? "alternative/tool" : "trend"} in a side note.`,
      detail: `Signal: ${sig.summary}.`,
    };
  }
}

function targetsOf(course: { lessons: { id: string; title: string; sectionId?: string }[]; sections: { id: string; title: string }[]; glossary: { term: string }[] }, obj: TrackedObject): ReviewTarget[] {
  const name = obj.name.toLowerCase();
  const out: ReviewTarget[] = [];
  const sectionHits = new Set<string>();
  for (const l of course.lessons) {
    if (l.title.toLowerCase().includes(name)) {
      out.push({ kind: "lesson", id: l.id, note: l.title });
      if (l.sectionId) sectionHits.add(l.sectionId);
    }
  }
  for (const s of course.sections) if (sectionHits.has(s.id)) out.push({ kind: "section", id: s.id, note: s.title });
  for (const g of course.glossary) if (g.term.toLowerCase().includes(name)) out.push({ kind: "glossary", id: g.term, note: g.term });
  return out;
}

/** Build a draft ReviewPack from the course's current signals (owner-triggered or monthly cron). */
export function buildReviewPack(
  courses: CourseStore, tracked: TrackedStore, signals: SignalStore,
  packs: ReviewPackStore, courseId: string, period = new Date().toISOString().slice(0, 7),
): ReviewPack | undefined {
  const course = courses.courseById(courseId);
  if (!course) return undefined;
  const objs = new Map(tracked.objectsOf(courseId).filter((o) => o.enabled).map((o) => [o.id, o]));
  // signals already sitting in a pending item of this course are not re-queued
  const allItems = packs.packsOf(courseId).flatMap((p) => p.items);
  const queued = new Set(allItems.filter((i) => i.status === "pending").map((i) => i.signalId));
  // D5: a rejected item re-nags next cycle — mark it so it stays highlighted
  const rejected = new Set(allItems.filter((i) => i.status === "rejected").map((i) => i.signalId));
  const items: ReviewItem[] = [];
  for (const sig of signals.signalsOf(courseId)) {
    if (queued.has(sig.id)) continue;
    const obj = objs.get(sig.objectId);
    if (!obj) continue;
    const targets = targetsOf(course, obj);
    const patch = patchFor(sig, obj, targets.length);
    if (rejected.has(sig.id)) patch.detail = `${patch.detail ?? ""} (re-nagged: rejected in an earlier cycle)`.trim();
    items.push({
      id: uuid(), packId: "", signalId: sig.id, targets,
      severity: SEVERITY[sig.type],
      patch,
      status: "pending",
    });
  }
  const pack: ReviewPack = { id: uuid(), courseId, period, createdAt: Date.now(), items };
  for (const i of pack.items) i.packId = pack.id;
  packs.putPack(pack);
  return pack;
}

// ---------- UP-4: approval flow (ADR-UP D5/D6) ----------

/** Owner resolves one item: accepted | rejected | edited (edit keeps the applied patch text). */
export function resolveItem(
  packs: ReviewPackStore, packId: string, itemId: string,
  status: "accepted" | "rejected" | "edited", patchText?: string,
): ReviewPack {
  const pack = packs.packById(packId);
  if (!pack) throw new Error("NOT_FOUND");
  const item = pack.items.find((i) => i.id === itemId);
  if (!item) throw new Error("NOT_FOUND");
  if (item.status !== "pending") throw new Error("ALREADY_RESOLVED");
  if (status === "edited") {
    if (!patchText?.trim()) throw new Error("PATCH_REQUIRED");
    item.patch = { ...item.patch, summary: patchText.trim() };
  }
  item.status = status;
  packs.updatePack(pack);
  return pack;
}

/**
 * Apply the pack: every accepted/edited item lands in the course changelog,
 * and the course's freshness_stamp moves to the pack's period.
 * Progress is untouched (D6). Rejected criticals aren't recorded here —
 * they re-nag in the next buildReviewPack cycle.
 */
export function applyPack(courses: CourseStore, packs: ReviewPackStore, packId: string): Course {
  const pack = packs.packById(packId);
  if (!pack) throw new Error("NOT_FOUND");
  const course = courses.courseById(pack.courseId);
  if (!course) throw new Error("NOT_FOUND");
  for (const item of pack.items) {
    if (item.status === "accepted" || item.status === "edited") {
      course.changelog.push({
        at: Date.now(), packId: pack.id, itemId: item.id, signalId: item.signalId,
        summary: item.patch.summary, status: item.status,
      });
    }
  }
  course.freshnessStamp = pack.period;
  courses.updateCourse(course);
  return course;
}
