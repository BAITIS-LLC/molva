/**
 * C-2 — course catalog, course page, enrollment.
 * Catalog is public; publishing and enrolling need roles/session.
 */
import type { Region } from "./store";
import { presetById, regionDefaultPreset } from "@saitory/lesson-format";
import { bannedStoryText, isStoryWorld } from "./storyworlds";

export type CourseStatus = "draft" | "published" | "archived";

export interface Course {
  id: string;
  ownerUserId: string;
  title: string;
  description: string;
  locale: string;
  curriculumTags: Record<string, string>; // {"board":"CBSE","exam":"JEE"}
  regionCode: Region;
  status: CourseStatus;
  lessons: CourseLesson[];
  sections: CourseSection[];
  /** P-7: course-term glossary for translation consistency (RU master → EN voice). */
  glossary: GlossaryTerm[];
  /** UP-4: last applied ReviewPack period (YYYY-MM) — «актуально на». */
  freshnessStamp?: string;
  /** UP-5: monthly ACU cap for radar sweep/pack agent work (null/absent = 50). */
  radarBudgetAcu?: number;
  /** R-4: presenter preset id (defaults to the region preset at creation). */
  presenterPreset?: string;
  /** IN-4: story-arc template id from STORYWORLDS — whitelist pick means
   *  religious-epic content is banned structurally, not by filter. */
  storyWorld?: string;
  /** IN-4: optional author-written arc blurb (≤400 chars, bannedStoryText-checked). */
  storyBlurb?: string;
  /** UP-4: applied changes, newest last. */
  changelog: ChangelogEntry[];
  createdAt: number;
}

export interface ChangelogEntry {
  at: number;
  packId: string;
  itemId: string;
  signalId: string;
  summary: string; // what changed and why
  status: "accepted" | "edited";
}

export interface GlossaryTerm { term: string; definition: string; aliases?: string[] }

export interface CourseLesson {
  id: string;
  ordinal: number;
  title: string;
  durationSec: number;
  packageUri: string; // signed lesson package from Studio (C-4 fills real URIs)
  sectionId?: string; // P-1: stage/section within the level
  /** R-5: curriculum/exam tags at lesson granularity ({"board":"CBSE","exam":"JEE"}). */
  curriculumTags?: Record<string, string>;
  /** Brief description / summary of the lesson. */
  summary?: string;
  /** Gate / checkpoint task description associated with the lesson. */
  gateTask?: string;
  /** Acceptance criteria for the lesson's task/check. */
  criteria?: string[];
}

export function normalizeCriteria(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    const list = raw.map((x) => String(x ?? "").trim()).filter(Boolean);
    return list.length ? list : undefined;
  }
  if (typeof raw === "string" && raw.trim()) {
    const list = raw.split(/\r?\n|;/).map((s) => s.trim()).filter(Boolean);
    return list.length ? list : undefined;
  }
  return undefined;
}

/** P-1: stage/section grouping inside a course ("level"), e.g. stage 0..3. */
export interface CourseSection {
  id: string;
  ordinal: number;
  title: string;
}

export interface Enrollment {
  userId: string;
  courseId: string;
  regionCode: Region;
  enrolledAt: number;
  status: "active" | "completed" | "dropped";
}

export interface CourseStore {
  putCourse(c: Course): void;
  courseById(id: string): Course | undefined;
  updateCourse(c: Course): void;
  /** published, newest first; optional region/curriculum-tag filters. */
  catalog(filter?: { region?: Region; tags?: { k: string; v: string }[]; lessonTag?: { k: string; v: string } }): Course[];
  putEnrollment(e: Enrollment): void;
  enrollmentOf(userId: string, courseId: string): Enrollment | undefined;
  enrollmentsOf(userId: string): Enrollment[];
  /** V-1 metrics: all enrollments of one course (any status). */
  enrollmentsByCourse(courseId: string): Enrollment[];
  enrollmentCount(courseId: string): number;
  coursesOf(ownerUserId: string): Course[];
}

export function memCourseStore(): CourseStore {
  const courses = new Map<string, Course>();
  const enrolls = new Map<string, Enrollment>(); // `${u}|${c}`
  return {
    putCourse: (c) => void courses.set(c.id, c),
    courseById: (id) => courses.get(id),
    updateCourse: (c) => void courses.set(c.id, c),
    catalog(filter = {}) {
      return [...courses.values()]
        .filter(
          (c) =>
            c.status === "published" &&
            (!filter.region || c.regionCode === filter.region) &&
            // R-5: every course-level tag must match; lessonTag matches ≥1 lesson.
            (filter.tags ?? []).every((t) => c.curriculumTags[t.k] === t.v) &&
            (!filter.lessonTag || c.lessons.some((l) => l.curriculumTags?.[filter.lessonTag!.k] === filter.lessonTag!.v)),
        )
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    putEnrollment: (e) => void enrolls.set(`${e.userId}|${e.courseId}`, e),
    enrollmentOf: (u, c) => enrolls.get(`${u}|${c}`),
    enrollmentsOf: (u) => [...enrolls.values()].filter((e) => e.userId === u),
    enrollmentsByCourse: (c) => [...enrolls.values()].filter((e) => e.courseId === c),
    enrollmentCount: (c) => [...enrolls.values()].filter((e) => e.courseId === c).length,
    coursesOf: (o) => [...courses.values()].filter((c) => c.ownerUserId === o),
  };
}

const uuid = () => crypto.randomUUID();

const TITLE_MAX = 200;
const BANNED_URI_SCHEMES = new Set(["javascript", "data", "vbscript"]);
/** A package locator. Script schemes are refused; internal ones (pkg, mem, context, …) stay. */
export function packageUriOk(raw: string): boolean {
  const u = raw.trim();
  if (!u || u.length > 500 || /[\s<>]/.test(u)) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(u);
  if (!scheme) return true;
  return !BANNED_URI_SCHEMES.has(scheme[1]!.toLowerCase());
}

/** Teacher creates a draft. */
export function createCourse(
  cs: CourseStore,
  ownerUserId: string,
  i: { title: string; description?: string; locale?: string; curriculumTags?: Record<string, string>; region: Region },
): Course {
  const title = i.title.trim();
  if (!title || title.length > TITLE_MAX) throw new Error("BAD_TITLE");
  const c: Course = {
    id: uuid(), ownerUserId, title, description: i.description ?? "",
    locale: i.locale ?? "en", curriculumTags: i.curriculumTags ?? {},
    regionCode: i.region, status: "draft", lessons: [], sections: [], glossary: [], changelog: [], createdAt: Date.now(),
    presenterPreset: regionDefaultPreset(i.region).id,
  };
  cs.putCourse(c);
  return c;
}

export interface LessonProblem { index: number; field: string; error: string }

/** Attach lessons (ordinals assigned by position) then publish.
 *  An id that already belongs to this course is kept, and a lesson republished
 *  in the same slot with the same title keeps its id so progress still matches. */
export function publishCourse(cs: CourseStore, c: Course, lessons: (Omit<CourseLesson, "id" | "ordinal"> & { id?: string })[]): Course {
  if (!Array.isArray(lessons) || lessons.length === 0) throw new Error("COURSE_EMPTY");
  const problems: LessonProblem[] = [];
  const built = lessons.map((l, i) => {
    const title = String(l.title ?? "").trim();
    if (!title || title.length > TITLE_MAX) problems.push({ index: i, field: "title", error: "BAD_TITLE" });
    const durationSec = Number(l.durationSec);
    if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 86_400) problems.push({ index: i, field: "durationSec", error: "BAD_DURATION" });
    const packageUri = String(l.packageUri ?? "").trim();
    if (!packageUriOk(packageUri)) problems.push({ index: i, field: "packageUri", error: "BAD_PACKAGE_URI" });
    const summary = typeof l.summary === "string" && l.summary.trim() ? l.summary.trim() : undefined;
    const gateTask = typeof l.gateTask === "string" && l.gateTask.trim() ? l.gateTask.trim() : undefined;
    const criteria = normalizeCriteria(l.criteria);
    const requested = typeof l.id === "string" ? l.id.trim() : "";
    const kept = (requested && c.lessons.some((x) => x.id === requested) ? requested : "")
      || (!requested && c.lessons[i]?.title === title ? c.lessons[i]!.id : "");
    return {
      id: kept || crypto.randomUUID(),
      ordinal: i + 1,
      title,
      durationSec,
      packageUri,
      ...(l.sectionId ? { sectionId: l.sectionId } : {}),
      ...(l.curriculumTags ? { curriculumTags: l.curriculumTags } : {}),
      ...(summary ? { summary } : {}),
      ...(gateTask ? { gateTask } : {}),
      ...(criteria ? { criteria } : {}),
    };
  });
  if (problems.length) {
    const err = new Error("BAD_LESSON") as Error & { details?: LessonProblem[] };
    err.details = problems;
    throw err;
  }
  c.lessons = built;
  c.status = "published";
  cs.updateCourse(c);
  return c;
}

/**
 * Add one lesson at the end of a course without touching the lessons already there
 * (publishCourse replaces the whole list). The course becomes published: a lesson sent
 * from Studio is meant to be seen.
 */
export function addLesson(cs: CourseStore, c: Course, l: { title: string; durationSec: number; packageUri: string; summary?: string }): CourseLesson {
  const title = String(l.title ?? "").trim();
  if (!title || title.length > TITLE_MAX) throw new Error("BAD_TITLE");
  const durationSec = Number(l.durationSec);
  if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 86_400) throw new Error("BAD_DURATION");
  const packageUri = String(l.packageUri ?? "").trim();
  if (!packageUriOk(packageUri)) throw new Error("BAD_PACKAGE_URI");
  const summary = typeof l.summary === "string" && l.summary.trim() ? l.summary.trim() : undefined;
  const lesson: CourseLesson = { id: crypto.randomUUID(), ordinal: c.lessons.length + 1, title, durationSec, packageUri, ...(summary ? { summary } : {}) };
  c.lessons = [...c.lessons, lesson];
  c.status = "published";
  cs.updateCourse(c);
  return lesson;
}

/** Update a lesson's metadata (title, summary, gateTask, criteria) on a course. */
export function updateLesson(
  cs: CourseStore,
  c: Course,
  lessonId: string,
  patch: { title?: string; summary?: string | null; gateTask?: string | null; criteria?: string[] | string | null; packageUri?: string; durationSec?: number },
): CourseLesson {
  const l = c.lessons.find((x) => x.id === lessonId);
  if (!l) throw new Error("NO_LESSON");
  if (patch.durationSec !== undefined) {
    // a re-published script has a new runtime; the player and the progress maths read it from here
    const d = Number(patch.durationSec);
    if (!Number.isFinite(d) || d <= 0 || d > 86_400) throw new Error("BAD_DURATION");
    l.durationSec = d;
  }
  if (patch.title !== undefined) {
    const t = String(patch.title).trim();
    if (!t) throw new Error("BAD_TITLE");
    l.title = t;
  }
  if (patch.packageUri !== undefined) {
    const u = String(patch.packageUri).trim();
    if (u) l.packageUri = u;
  }
  if (patch.summary !== undefined) {
    const s = typeof patch.summary === "string" ? patch.summary.trim() : "";
    if (s) l.summary = s; else delete l.summary;
  }
  if (patch.gateTask !== undefined) {
    const g = typeof patch.gateTask === "string" ? patch.gateTask.trim() : "";
    if (g) l.gateTask = g; else delete l.gateTask;
  }
  if (patch.criteria !== undefined) {
    const cr = patch.criteria === null ? undefined : normalizeCriteria(patch.criteria);
    if (cr) l.criteria = cr; else delete l.criteria;
  }
  cs.updateCourse(c);
  return l;
}

/** Add a stage/section to a course (owner only — route checks). */
export function addSection(cs: CourseStore, c: Course, title: string): CourseSection {
  const s: CourseSection = { id: uuid(), ordinal: c.sections.length + 1, title };
  c.sections.push(s);
  cs.updateCourse(c);
  return s;
}

/** Assign a lesson to a section (must both belong to the same course). */
export function assignLessonToSection(cs: CourseStore, c: Course, lessonId: string, sectionId: string): CourseLesson {
  const s = c.sections.find((x) => x.id === sectionId);
  if (!s) throw new Error("NO_SECTION");
  const l = c.lessons.find((x) => x.id === lessonId);
  if (!l) throw new Error("NO_LESSON");
  l.sectionId = sectionId;
  cs.updateCourse(c);
  return l;
}

/** P-7: replace the course glossary (owner only — route checks). Dedupes by lowercase term. */
export function setGlossary(cs: CourseStore, c: Course, terms: { term: string; definition: string; aliases?: string[] }[]): Course {
  const seen = new Set<string>();
  c.glossary = terms.filter((t) => {
    const k = t.term.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map((t) => ({
    term: t.term.trim(), definition: t.definition.trim(),
    ...(t.aliases ? { aliases: t.aliases.filter((a) => a.trim()).map((a) => a.trim()) } : {}),
  }));
  cs.updateCourse(c);
  return c;
}

/** Student enrolls in a published course; idempotent. */
/** R-4: owner picks the course presenter preset; unknown ids rejected. */
export function setPresenterPreset(cs: CourseStore, courseId: string, ownerUserId: string, presetId: string): Course {
  const c = cs.courseById(courseId);
  if (!c) throw new Error("NOT_FOUND");
  if (c.ownerUserId !== ownerUserId) throw new Error("NOT_OWNER");
  if (!presetById(presetId)) throw new Error("UNKNOWN_PRESET");
  c.presenterPreset = presetId;
  cs.putCourse(c);
  return c;
}

/** R-5: owner edits course curriculum/exam tags (draft or published). */
export function setCurriculumTags(cs: CourseStore, courseId: string, ownerUserId: string, tags: Record<string, string>): Course {
  const c = cs.courseById(courseId);
  if (!c) throw new Error("NOT_FOUND");
  if (c.ownerUserId !== ownerUserId) throw new Error("NOT_OWNER");
  for (const [k, v] of Object.entries(tags)) if (typeof v !== "string" || !k.trim()) throw new Error("BAD_TAGS");
  c.curriculumTags = { ...tags };
  cs.putCourse(c);
  return c;
}

/** IN-4: owner attaches a story-arc template (and optional custom blurb) to a course.
 *  `worldId` must be in the STORYWORLDS whitelist — no user-defined worlds, so
 *  religious-epic anchors are impossible by construction. The blurb is free
 *  text and therefore runs through the denylist. Pass null/undefined worldId
 *  to clear. */
export function setStoryWorld(cs: CourseStore, courseId: string, ownerUserId: string, worldId: string | null | undefined, storyBlurb?: string): Course {
  const c = cs.courseById(courseId);
  if (!c) throw new Error("NOT_FOUND");
  if (c.ownerUserId !== ownerUserId) throw new Error("NOT_OWNER");
  if (worldId != null && !isStoryWorld(worldId)) throw new Error("BAD_WORLD");
  if (storyBlurb !== undefined) {
    if (typeof storyBlurb !== "string" || storyBlurb.length > 400) throw new Error("BAD_BLURB");
    const bad = bannedStoryText(storyBlurb);
    if (bad) throw new Error("BANNED_STORY:" + bad);
    if (storyBlurb.trim()) c.storyBlurb = storyBlurb.trim(); else delete c.storyBlurb;
  }
  if (worldId == null) delete c.storyWorld; else c.storyWorld = worldId;
  cs.putCourse(c);
  return c;
}

export function enroll(cs: CourseStore, userId: string, courseId: string, region: Region): Enrollment {
  const course = cs.courseById(courseId);
  if (!course || course.status !== "published") throw new Error("COURSE_NOT_PUBLISHED");
  const existing = cs.enrollmentOf(userId, courseId);
  if (existing) return existing;
  const e: Enrollment = { userId, courseId, regionCode: region, enrolledAt: Date.now(), status: "active" };
  cs.putEnrollment(e);
  return e;
}
