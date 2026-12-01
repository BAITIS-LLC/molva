/**
 * P-1 — program → level → stage/section → lesson.
 * A program groups courses ("levels") into a catalog with recommended routes
 * and per-level prerequisites (other levels of the same program that must be
 * completed first). A level is just a course reference + catalog position;
 * stage/section grouping lives inside the course (CourseSection).
 */
import type { Region } from "./store";
import type { CourseStore, Enrollment } from "./courses";
import { enroll } from "./courses";
import type { ProgressStore } from "./progress";

export interface ProgramLevel {
  courseId: string;
  /** Catalog position — a number label, NOT an enforced order. */
  position: number;
  /** Other levels of this program that must be completed before enrolling. */
  prerequisites: string[]; // courseIds
  /** Skill tag shown in the catalog ("nature", "lighting", ...). */
  skillTag?: string;
}

export interface ProgramRoute {
  id: string;
  title: string; // e.g. "Game environments"
  /** Ordered level courseIds forming the recommended path. */
  levelCourseIds: string[];
  accent?: string; // capstone focus description
}

export interface Program {
  id: string;
  ownerUserId: string;
  title: string;
  description: string;
  locale: string;
  regionCode: Region;
  levels: ProgramLevel[];
  routes: ProgramRoute[];
  createdAt: number;
}

export interface ProgramStore {
  putProgram(p: Program): void;
  programById(id: string): Program | undefined;
  updateProgram(p: Program): void;
  /** All programs, newest first; optional region filter. */
  list(filter?: { region?: Region }): Program[];
}

export function memProgramStore(): ProgramStore {
  const programs = new Map<string, Program>();
  return {
    putProgram: (p) => void programs.set(p.id, p),
    programById: (id) => programs.get(id),
    updateProgram: (p) => void programs.set(p.id, p),
    list: (filter = {}) =>
      [...programs.values()]
        .filter((p) => !filter.region || p.regionCode === filter.region)
        .sort((a, b) => b.createdAt - a.createdAt),
  };
}

const uuid = () => crypto.randomUUID();

export function createProgram(
  ps: ProgramStore,
  ownerUserId: string,
  i: { title: string; description?: string; locale?: string; region: Region },
): Program {
  const p: Program = {
    id: uuid(), ownerUserId, title: i.title, description: i.description ?? "",
    locale: i.locale ?? "en", regionCode: i.region, levels: [], routes: [], createdAt: Date.now(),
  };
  ps.putProgram(p);
  return p;
}

/** Attach a course as a level at a catalog position. Idempotent per courseId. */
export function attachLevel(
  ps: ProgramStore,
  p: Program,
  level: Omit<ProgramLevel, never>,
): ProgramLevel {
  const existing = p.levels.find((l) => l.courseId === level.courseId);
  if (existing) {
    existing.position = level.position;
    existing.prerequisites = level.prerequisites;
    if (level.skillTag !== undefined) existing.skillTag = level.skillTag; else delete existing.skillTag;
    ps.updateProgram(p);
    return existing;
  }
  for (const pre of level.prerequisites)
    if (!p.levels.some((l) => l.courseId === pre)) throw new Error("PREREQ_NOT_LEVEL");
  const l: ProgramLevel = { ...level };
  p.levels.push(l);
  ps.updateProgram(p);
  return l;
}

export function addRoute(
  ps: ProgramStore,
  p: Program,
  i: { title: string; levelCourseIds: string[]; accent?: string },
): ProgramRoute {
  for (const c of i.levelCourseIds)
    if (!p.levels.some((l) => l.courseId === c)) throw new Error("ROUTE_UNKNOWN_LEVEL");
  const r: ProgramRoute = { id: uuid(), title: i.title, levelCourseIds: [...i.levelCourseIds], ...(i.accent !== undefined ? { accent: i.accent } : {}) };
  p.routes.push(r);
  ps.updateProgram(p);
  return r;
}

/** Prereq courseIds of a level the user has NOT completed (course_complete badge). */
export function missingPrerequisites(
  ps: ProgramStore,
  progress: ProgressStore,
  userId: string,
  programId: string,
  courseId: string,
): string[] | null {
  const p = ps.programById(programId);
  if (!p) return null;
  const lvl = p.levels.find((l) => l.courseId === courseId);
  if (!lvl) return null;
  return lvl.prerequisites.filter((pre) => !progress.hasBadge(userId, "course_complete", pre));
}

/** Enroll in a program level; hard-gated on prerequisite levels being completed. */
export function enrollInLevel(
  ps: ProgramStore,
  cs: CourseStore,
  progress: ProgressStore,
  userId: string,
  programId: string,
  courseId: string,
  region: Region,
): Enrollment {
  const missing = missingPrerequisites(ps, progress, userId, programId, courseId);
  if (missing === null) throw new Error("NO_LEVEL");
  if (missing.length) throw new Error("LEVEL_LOCKED");
  return enroll(cs, userId, courseId, region);
}
