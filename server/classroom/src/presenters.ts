/**
 * One presenter profile per teacher (or school). A course points at a profile
 * plus a placement; a lesson may override the placement per beat.
 */
import type { PresenterPlacement } from "@saitory/lesson-format";
import { parsePresenterArgs, presetPlacement } from "@saitory/lesson-format";

export interface PresenterLook {
  outfit: "sari" | "base";
  hairStyle: "plait" | "bun";
  bindi: boolean;
  sariColor: string;
  borderColor: string;
  blouseColor: string;
  /** the five palette colours the Studio presenter screen edits */
  appearance?: PresenterAppearance;
  /** expert colours by material name, as the VRM model names them */
  slots?: Record<string, string>;
}
export interface PresenterAppearance { skin: string; hair: string; eyes: string; outfit: string; accessory: string }
const HEX = /^#[0-9a-fA-F]{6}$/;
const APPEARANCE_KEYS = ["skin", "hair", "eyes", "outfit", "accessory"] as const;
export const MAX_LOOK_SLOTS = 80;

export interface PresenterProfile {
  id: string;
  ownerUserId: string;
  schoolId?: string;
  name: string;
  look: PresenterLook;
  voiceId?: string;
  placement: PresenterPlacement;
  createdAt: number;
  updatedAt: number;
}

export interface CoursePresenterLink {
  courseId: string;
  profileId: string;
  placement: PresenterPlacement;
}

export interface LessonPresenterLink {
  lessonId: string;
  placement?: PresenterPlacement;
  beatOverrides?: { beat: string; placement: PresenterPlacement }[];
}

export interface PresenterStore {
  put(p: PresenterProfile): void;
  get(id: string): PresenterProfile | undefined;
  ofOwner(userId: string): PresenterProfile[];
  remove(id: string): void;
  putCourse(link: CoursePresenterLink): void;
  course(courseId: string): CoursePresenterLink | undefined;
  putLesson(link: LessonPresenterLink): void;
  lesson(lessonId: string): LessonPresenterLink | undefined;
}

const DEFAULT_LOOK: PresenterLook = {
  outfit: "sari", hairStyle: "plait", bindi: true,
  sariColor: "#b83250", borderColor: "#e8b84b", blouseColor: "#2a5c45",
};

export function memPresenterStore(): PresenterStore {
  const profiles = new Map<string, PresenterProfile>();
  const courses = new Map<string, CoursePresenterLink>();
  const lessons = new Map<string, LessonPresenterLink>();
  return {
    put: (p) => profiles.set(p.id, p),
    get: (id) => profiles.get(id),
    ofOwner: (userId) => [...profiles.values()].filter((p) => p.ownerUserId === userId),
    remove: (id) => { profiles.delete(id); },
    putCourse: (link) => courses.set(link.courseId, link),
    course: (id) => courses.get(id),
    putLesson: (link) => lessons.set(link.lessonId, link),
    lesson: (id) => lessons.get(id),
  };
}

export function defaultPlacement(): PresenterPlacement {
  return presetPlacement("corner")!;
}

export function lookFrom(raw: unknown): PresenterLook | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<PresenterLook>;
  if (o.outfit !== "sari" && o.outfit !== "base") return null;
  if (o.hairStyle !== "plait" && o.hairStyle !== "bun") return null;
  if (typeof o.bindi !== "boolean") return null;
  for (const key of ["sariColor", "borderColor", "blouseColor"] as const) {
    if (typeof o[key] !== "string" || !/^#[0-9a-fA-F]{6}$/.test(o[key])) return null;
  }
  // The palette and the expert colours are optional. A malformed one is refused whole:
  // saving "most of" a look would quietly change what the presenter looks like.
  const out: PresenterLook = { outfit: o.outfit, hairStyle: o.hairStyle, bindi: o.bindi, sariColor: o.sariColor!, borderColor: o.borderColor!, blouseColor: o.blouseColor! };
  if (o.appearance !== undefined) {
    const a = o.appearance as Partial<PresenterAppearance> | null;
    if (!a || typeof a !== "object" || APPEARANCE_KEYS.some((k) => typeof a[k] !== "string" || !HEX.test(a[k]!))) return null;
    out.appearance = { skin: a.skin!, hair: a.hair!, eyes: a.eyes!, outfit: a.outfit!, accessory: a.accessory! };
  }
  if (o.slots !== undefined) {
    const entries = o.slots && typeof o.slots === "object" && !Array.isArray(o.slots) ? Object.entries(o.slots) : null;
    if (!entries || entries.length > MAX_LOOK_SLOTS || entries.some(([k, v]) => !k || k.length > 80 || typeof v !== "string" || !HEX.test(v))) return null;
    out.slots = Object.fromEntries(entries);
  }
  return out;
}

export function placementFrom(raw: unknown): PresenterPlacement | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as { layout?: string; rect?: PresenterPlacement["rect"]; crop?: string };
  if (o.rect && typeof o.rect === "object") {
    const parsed = parsePresenterArgs(`x=${o.rect.x} y=${o.rect.y} w=${o.rect.w} h=${o.rect.h}${o.crop ? ` crop=${o.crop}` : ""}`);
    if (!parsed) return null;
    if (o.layout && presetPlacement(o.layout)) parsed.layout = o.layout as PresenterPlacement["layout"];
    return parsed;
  }
  if (typeof o.layout === "string") return presetPlacement(o.layout);
  return null;
}

export { DEFAULT_LOOK };

export function handlePresenters(ctx: {
  method: string;
  path: string;
  body: Record<string, unknown>;
  user: { id: string } | undefined;
  isTeacher: boolean;
  ownsCourse: (courseId: string) => boolean;
  store: PresenterStore;
  now?: number;
}): { status: number; body: unknown } | null {
  const { method, path, body, user, store } = ctx;
  const now = ctx.now ?? Date.now();
  const coursePresenter = /^\/courses\/([^/]+)\/presenter$/.exec(path);
  const lessonPresenter = /^\/courses\/([^/]+)\/lessons\/([^/]+)\/presenter$/.exec(path);
  const one = /^\/presenters\/([^/]+)$/.exec(path);
  if (path !== "/presenters" && !one && !coursePresenter && !lessonPresenter) return null;
  // R-4 still sends { presetId }. That update is the course preset, not a profile link.
  if (coursePresenter && method === "PUT" && body.presetId != null && body.profileId == null) return null;
  if (!user) return { status: 401, body: { error: "UNAUTHORIZED" } };
  if (!ctx.isTeacher) return { status: 403, body: { error: "NOT_TEACHER" } };

  if (method === "GET" && path === "/presenters") return { status: 200, body: { presenters: store.ofOwner(user.id) } };
  if (method === "POST" && path === "/presenters") {
    // a look that was sent but is malformed is an error; only a missing one gets the default
    if (body.look !== undefined && !lookFrom(body.look)) return { status: 400, body: { error: "BAD_PRESENTER" } };
    const look = lookFrom(body.look) ?? DEFAULT_LOOK;
    const placement = placementFrom(body.placement) ?? defaultPlacement();
    const profile: PresenterProfile = {
      id: crypto.randomUUID(), ownerUserId: user.id, name: String(body.name ?? "Presenter").slice(0, 80),
      ...(typeof body.schoolId === "string" ? { schoolId: body.schoolId } : {}),
      look, placement, ...(typeof body.voiceId === "string" ? { voiceId: body.voiceId } : {}),
      createdAt: now, updatedAt: now,
    };
    store.put(profile);
    return { status: 201, body: { presenter: profile } };
  }
  if (one) {
    const profile = store.get(decodeURIComponent(one[1]!));
    if (!profile || profile.ownerUserId !== user.id) return { status: 404, body: { error: "NOT_FOUND" } };
    if (method === "GET") return { status: 200, body: { presenter: profile } };
    if (method === "DELETE") { store.remove(profile.id); return { status: 200, body: { ok: true } }; }
    if (method === "PUT") {
      const look = body.look ? lookFrom(body.look) : profile.look;
      const placement = body.placement ? placementFrom(body.placement) : profile.placement;
      if (!look || !placement) return { status: 400, body: { error: "BAD_PRESENTER" } };
      const next: PresenterProfile = { ...profile, name: body.name ? String(body.name).slice(0, 80) : profile.name, look, placement, updatedAt: now };
      // the voice is part of the profile: a string sets it, null clears it
      if (typeof body.voiceId === "string" && body.voiceId.trim()) next.voiceId = body.voiceId.trim().slice(0, 80);
      else if (body.voiceId === null) delete next.voiceId;
      store.put(next);
      return { status: 200, body: { presenter: next } };
    }
  }
  if (coursePresenter && method === "PUT") {
    const courseId = coursePresenter[1]!;
    if (!ctx.ownsCourse(courseId)) return { status: 403, body: { error: "FORBIDDEN" } };
    const profile = store.get(String(body.profileId ?? ""));
    if (!profile || profile.ownerUserId !== user.id) return { status: 404, body: { error: "NOT_FOUND" } };
    const placement = body.placement ? placementFrom(body.placement) : profile.placement;
    if (!placement) return { status: 400, body: { error: "BAD_PLACEMENT" } };
    const link = { courseId, profileId: profile.id, placement };
    store.putCourse(link);
    return { status: 200, body: { presenter: link } };
  }
  if (coursePresenter && method === "GET") {
    const courseId = coursePresenter[1]!;
    if (!ctx.ownsCourse(courseId)) return { status: 403, body: { error: "FORBIDDEN" } };
    const link = store.course(courseId);
    return { status: 200, body: { presenter: link ?? null } };
  }
  if (lessonPresenter && (method === "PUT" || method === "GET")) {
    const courseId = lessonPresenter[1]!;
    const lessonId = lessonPresenter[2]!;
    if (!ctx.ownsCourse(courseId)) return { status: 403, body: { error: "FORBIDDEN" } };
    if (method === "GET") return { status: 200, body: { presenter: store.lesson(lessonId) ?? null } };
    const placement = body.placement ? placementFrom(body.placement) : undefined;
    if (body.placement && !placement) return { status: 400, body: { error: "BAD_PLACEMENT" } };
    const beatOverrides = Array.isArray(body.beatOverrides)
      ? (body.beatOverrides as { beat?: string; placement?: unknown }[]).flatMap((row) => {
          const p = placementFrom(row.placement);
          return p && row.beat ? [{ beat: String(row.beat), placement: p }] : [];
        })
      : undefined;
    const link = { lessonId, ...(placement ? { placement } : {}), ...(beatOverrides ? { beatOverrides } : {}) };
    store.putLesson(link);
    return { status: 200, body: { presenter: link } };
  }
  return { status: 405, body: { error: "METHOD" } };
}
