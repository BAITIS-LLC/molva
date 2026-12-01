/** SP learning spaces — shared model (ADR-SP D1/D7) + text space (SP-1).
 *  A Space is a course-scoped interactive surface; each student gets a private
 *  SpaceSession holding their own document/scene state. Access: space read =
 *  course owner or enrolled student; session write = session owner only. */
import { lintLesson, type LessonFinding } from "@saitory/lesson-format";
import type { CourseStore } from "./courses";

export type SpaceKind = "text" | "code" | "ai" | "3d" | "engine";
export interface Space {
  id: string; courseId: string; lessonId: string | null;
  kind: SpaceKind; title: string; createdBy: string; createdAt: number;
  /** kind-specific teacher config — code: {spec}, ai: {prompts[]}, etc. */
  config: Record<string, unknown>;
}
export interface SpaceSession {
  id: string; spaceId: string; userId: string;
  state: Record<string, unknown>; updatedAt: number;
}
export interface SpaceStore {
  putSpace: (s: Space) => void;
  spaceById: (id: string) => Space | undefined;
  spacesOfCourse: (courseId: string) => Space[];
  putSession: (s: SpaceSession) => void;
  sessionFor: (spaceId: string, userId: string) => SpaceSession;
  sessionById: (id: string) => SpaceSession | undefined;
}
let seq = 0;
const nid = (p: string) => `${p}-${Date.now().toString(36)}-${++seq}`;
export function memSpaceStore(): SpaceStore {
  const spaces = new Map<string, Space>(), sessions = new Map<string, SpaceSession>();
  const api: SpaceStore = {
    putSpace: (s) => void spaces.set(s.id, s),
    spaceById: (id) => spaces.get(id),
    spacesOfCourse: (c) => [...spaces.values()].filter((s) => s.courseId === c),
    putSession: (s) => void sessions.set(s.id, s),
    sessionFor: (spaceId, userId) => {
      const ex = [...sessions.values()].find((s) => s.spaceId === spaceId && s.userId === userId);
      if (ex) return ex;
      const s: SpaceSession = { id: nid("ss"), spaceId, userId, state: {}, updatedAt: Date.now() };
      api.putSession(s); return s; // through putSession → pg write-through sees creates too
    },
    sessionById: (id) => sessions.get(id),
  };
  return api;
}
/** course owner creates a space; enrolled students see it in the catalog */
export function createSpace(courses: CourseStore, courseId: string, byUserId: string, kind: SpaceKind, title: string, lessonId?: string): Space {
  const c = courses.courseById(courseId);
  if (!c) throw new Error("NOT_FOUND");
  if (c.ownerUserId !== byUserId) throw new Error("NOT_OWNER");
  if (!["text", "code", "ai", "3d", "engine"].includes(kind)) throw new Error("BAD_KIND");
  if (lessonId && !c.lessons.some((l) => l.id === lessonId)) throw new Error("BAD_LESSON");
  const s: Space = { id: nid("sp"), courseId, lessonId: lessonId ?? null, kind, title: title.trim() || kind, createdBy: byUserId, createdAt: Date.now(), config: {} };
  return s;
}

// ---------- SP-1 text space ----------
/** Script-doctor: run the lesson linter on a .lesson fountain draft. */
export function scriptDoctor(text: string): LessonFinding[] {
  return lintLesson(text).findings;
}
/** Mentor mode: structural guidance from the document itself — no external calls. */
export function mentorHints(text: string): { code: string; hint: string }[] {
  const { doc } = lintLesson(text);
  const hints: { code: string; hint: string }[] = [];
  if (doc.beats.length === 0) hints.push({ code: "NO_BEATS", hint: "Add at least one `.BEAT` — a lesson without beats renders as a single static frame." });
  const beatWords = (b: { says: { text: string }[] }) => b.says.reduce((a, s) => a + s.text.split(/\s+/).filter(Boolean).length, 0);
  for (const b of doc.beats) {
    const words = beatWords(b);
    if (words > 220) hints.push({ code: "LONG_BEAT", hint: `Beat "${b.name}" has ${words} presenter words — split it: attention drops past ~90 seconds of uninterrupted talk.` });
    if (words === 0) hints.push({ code: "SILENT_BEAT", hint: `Beat "${b.name}" has no presenter text — the avatar stands silent.` });
  }
  const total = doc.beats.reduce((a, b) => a + beatWords(b), 0);
  if (doc.beats.length > 0 && total < 60) hints.push({ code: "THIN_LESSON", hint: `Only ${total} presenter words — under a minute of narration; is this a complete lesson?` });
  if (!doc.meta.objective) hints.push({ code: "NO_OBJECTIVE", hint: "Set `objective:` in the lesson header — Bloom-objective tracking needs it (BC units)." });
  return hints;
}
