/**
 * Age modes and parent links (ADR-FAMILY).
 *
 * Self-registration stays 18+. A school roster may create a child (ageBand 6–17)
 * or an adult learner (18+). The age mode is derived from ageBand when the
 * learner is on a roster, otherwise from birth year. Defaults get stricter as
 * the child gets younger. A parent can tighten them further and can grant
 * messaging or the AI tutor, but cannot open a channel the age mode forbids.
 */
import { codeHash, newFirstLoginCode, type ChildPolicy, type GuardianLink, type MessagingLevel, type SchoolStore } from "./schools";
import type { CourseStore } from "./courses";
import { nowDate } from "./clock";
import type { ProgressStore } from "./progress";
import type { MessagingStore } from "./messaging";
import type { Store, User } from "./store";
import { SCHOOL_TZ } from "./usepolicy";

export type AgeMode = "under13" | "teen" | "adult";

export interface AgeDefaults {
  messaging: MessagingLevel;
  aiTutor: boolean;
  avatarsSocial: boolean;
  quietFrom: string;
  quietTo: string;
  screenMinutes: number | null;
}

export const AGE_DEFAULTS: Record<AgeMode, AgeDefaults> = {
  under13: { messaging: "off", aiTutor: false, avatarsSocial: false, quietFrom: "19:00", quietTo: "08:00", screenMinutes: 45 },
  teen: { messaging: "teacher", aiTutor: false, avatarsSocial: false, quietFrom: "21:00", quietTo: "07:00", screenMinutes: 90 },
  adult: { messaging: "teacher", aiTutor: true, avatarsSocial: true, quietFrom: "22:00", quietTo: "06:00", screenMinutes: null },
};

export function ageModeOf(input: { ageBand?: number | null | undefined; birthYear?: number | null | undefined }, now = Date.now()): AgeMode {
  const band = input.ageBand;
  if (band != null && band > 0) {
    if (band < 13) return "under13";
    if (band < 18) return "teen";
    return "adult";
  }
  const year = input.birthYear;
  if (year == null || year <= 0) return "under13";
  const age = new Date(now).getUTCFullYear() - year;
  if (age < 13) return "under13";
  if (age < 18) return "teen";
  return "adult";
}

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return null;
  return h! * 60 + m!;
};

/** Quiet window that covers at least the age default. A parent may only extend it. */
function quietCovering(defFrom: string, defTo: string, askedFrom?: string, askedTo?: string): { quietFrom: string; quietTo: string } {
  const a = mins(askedFrom ?? "");
  const b = mins(askedTo ?? "");
  const df = mins(defFrom)!;
  const dt = mins(defTo)!;
  if (a == null || b == null) return { quietFrom: defFrom, quietTo: defTo };
  // Overnight windows: start should be <= default start, end >= default end, when both cross midnight.
  const earlier = a <= df ? askedFrom! : defFrom;
  const later = b >= dt ? askedTo! : defTo;
  return { quietFrom: earlier, quietTo: later };
}

export function capPolicy(mode: AgeMode, asked: Partial<ChildPolicy> | undefined, now = Date.now()): ChildPolicy {
  const d = AGE_DEFAULTS[mode];
  let messaging = asked?.messaging ?? d.messaging;
  if (mode === "under13" && messaging === "class") messaging = "teacher";
  if (mode === "under13" && messaging !== "off" && messaging !== "teacher") messaging = "off";
  let screen = asked?.screenMinutes === undefined ? d.screenMinutes : asked.screenMinutes;
  if (d.screenMinutes != null) {
    if (screen == null || screen > d.screenMinutes) screen = d.screenMinutes;
    if (screen < 15) screen = 15;
  }
  const quiet = quietCovering(d.quietFrom, d.quietTo, asked?.quietFrom, asked?.quietTo);
  return {
    studentUserId: asked?.studentUserId ?? "",
    messaging,
    aiTutor: mode === "adult" ? true : asked?.aiTutor === true,
    avatarsSocial: mode === "under13" ? false : mode === "adult" ? asked?.avatarsSocial !== false : asked?.avatarsSocial === true,
    ...quiet,
    screenMinutes: screen,
    updatedAt: now,
  };
}

/** Minutes after midnight in an IANA zone. Quiet hours are school-local, not UTC. */
export function minutesInZone(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const bag: Record<string, string> = {};
  for (const p of parts) bag[p.type] = p.value;
  const hour = Number(bag.hour);
  return (hour === 24 ? 0 : hour) * 60 + Number(bag.minute);
}

export function inQuietHours(from: string, to: string, now: Date, timeZone = "UTC"): boolean {
  const cur = minutesInZone(now, timeZone);
  const a = mins(from);
  const b = mins(to);
  if (a == null || b == null || Number.isNaN(cur)) return false;
  if (a === b) return false;
  if (a < b) return cur >= a && cur < b;
  return cur >= a || cur < b;
}

export function messagingAllows(schools: SchoolStore, studentId: string, channel: "teacher" | "peer"): { ok: true } | { ok: false; error: string } {
  const st = schools.schoolStudentByUserId(studentId);
  if (!st) return { ok: true };
  const mode = ageModeOf({ ageBand: st.ageBand });
  const policy = capPolicy(mode, schools.childPolicyOf(studentId));
  if (channel === "peer") {
    if (mode !== "teen" || policy.messaging !== "class") return { ok: false, error: "AGE_MESSAGING" };
    if (schools.schoolById(st.schoolId)?.contractFlags.peerMessaging !== true) return { ok: false, error: "PEER_MESSAGING_OFF" };
    return { ok: true };
  }
  if (policy.messaging === "off") return { ok: false, error: "AGE_MESSAGING" };
  return { ok: true };
}

export function aiTutorAllows(schools: SchoolStore, studentId: string, hasAiConsent: boolean): boolean {
  const st = schools.schoolStudentByUserId(studentId);
  if (!st) return true;
  const mode = ageModeOf({ ageBand: st.ageBand });
  if (mode === "adult") return true;
  const policy = capPolicy(mode, schools.childPolicyOf(studentId));
  return policy.aiTutor && hasAiConsent;
}

export function socialAvatarsAllowed(schools: SchoolStore, studentId: string): boolean {
  const st = schools.schoolStudentByUserId(studentId);
  if (!st) return true;
  return capPolicy(ageModeOf({ ageBand: st.ageBand }), schools.childPolicyOf(studentId)).avatarsSocial;
}

export function parentOf(schools: SchoolStore, parentUserId: string, studentUserId: string): GuardianLink | undefined {
  return schools.guardiansOfParent(parentUserId).find((g) => g.studentUserId === studentUserId);
}

export function issueGuardianInvite(schools: SchoolStore, schoolId: string, studentUserId: string, now = Date.now()): { link: GuardianLink; code: string } {
  const code = newFirstLoginCode();
  const link: GuardianLink = {
    id: crypto.randomUUID(),
    schoolId,
    studentUserId,
    parentUserId: null,
    inviteCodeHash: codeHash(code),
    inviteExpiresAt: now + 7 * 24 * 3600 * 1000,
    status: "pending",
    createdAt: now,
  };
  schools.putGuardian(link);
  return { link, code };
}

export interface FamilyCtx {
  method: string;
  path: string;
  body: Record<string, unknown>;
  user: User | undefined;
  store: Store;
  schools: SchoolStore;
  courses: CourseStore;
  progress: ProgressStore;
  messaging: MessagingStore;
  now?: number;
}

function isParent(store: Store, id: string): boolean {
  return store.rolesOf(id).some((r) => r.kind === "parent");
}

export function handleFamily(ctx: FamilyCtx): { status: number; body: unknown } | null {
  const { method, path, body, user, store, schools, courses, progress, messaging } = ctx;
  const now = ctx.now ?? Date.now();
  if (path !== "/me/guardian/redeem" && path !== "/me/children" && !path.startsWith("/me/children/")) return null;
  if (!user) return { status: 401, body: { error: "UNAUTHORIZED" } };
  if (!isParent(store, user.id)) return { status: 403, body: { error: "NOT_PARENT" } };

  if (method === "POST" && path === "/me/guardian/redeem") {
    const link = schools.guardianByCode(String(body.code ?? ""));
    if (!link || link.status !== "pending" || (link.inviteExpiresAt ?? 0) < now) return { status: 400, body: { error: "BAD_CODE" } };
    const next: GuardianLink = { ...link, parentUserId: user.id, status: "active", inviteCodeHash: null };
    schools.putGuardian(next);
    return { status: 200, body: { link: { id: next.id, studentUserId: next.studentUserId, schoolId: next.schoolId } } };
  }

  if (method === "GET" && path === "/me/children") {
    const children = schools.guardiansOfParent(user.id).map((g) => {
      const st = schools.schoolStudentByUserId(g.studentUserId);
      const mode = ageModeOf({ ageBand: st?.ageBand, birthYear: store.userById(g.studentUserId)?.birthYear });
      return {
        userId: g.studentUserId,
        displayName: store.userById(g.studentUserId)?.displayName ?? "",
        ageBand: st?.ageBand ?? null,
        ageMode: mode,
        policy: capPolicy(mode, schools.childPolicyOf(g.studentUserId)),
      };
    });
    return { status: 200, body: { children } };
  }

  const parts = path.split("/");
  const studentId = parts[3] ?? "";
  const link = parentOf(schools, user.id, studentId);
  if (!link) return { status: 403, body: { error: "NOT_GUARDIAN" } };
  const st = schools.schoolStudentByUserId(studentId);
  const mode = ageModeOf({ ageBand: st?.ageBand, birthYear: store.userById(studentId)?.birthYear });

  if (method === "GET" && parts.length === 5 && parts[4] === "progress") {
    const rows = progress.all(studentId).map((p) => ({
      courseId: p.courseId,
      courseTitle: courses.courseById(p.courseId)?.title ?? "",
      lessonId: p.lessonId,
      state: p.state,
      quizScore: p.quizScore,
    }));
    return { status: 200, body: { ageMode: mode, progress: rows } };
  }

  if (method === "GET" && parts.length === 5 && parts[4] === "threads") {
    if (mode === "adult") return { status: 403, body: { error: "ADULT_PRIVATE" } };
    const threads = messaging.threadsOfUser(studentId).map((t) => ({
      id: t.id,
      kind: t.kind,
      messages: messaging.messagesOf(t.id).map((m) => ({
        id: m.id,
        authorName: store.userById(m.authorUserId)?.displayName ?? "",
        body: m.body,
        createdAt: m.createdAt,
      })),
    }));
    return { status: 200, body: { threads } };
  }

  if (method === "PUT" && parts.length === 5 && parts[4] === "controls") {
    const asked = body as Partial<ChildPolicy>;
    const policy = capPolicy(mode, { ...asked, studentUserId: studentId }, now);
    schools.putChildPolicy(policy);
    const grant = (kind: "messaging" | "ai_usage", on: boolean) => {
      const existing = schools.parentalConsentsOf(studentId, kind).filter((c) => c.revokedAt === null);
      if (on && existing.length === 0) {
        schools.putParentalConsent({
          id: crypto.randomUUID(), studentId, kind, fileUri: "parent-control",
          grantedByUserId: user.id, grantedAt: now, revokedAt: null,
        });
      }
      if (!on) for (const c of existing) schools.revokeParentalConsent(c.id);
    };
    grant("messaging", policy.messaging !== "off");
    grant("ai_usage", policy.aiTutor);
    return { status: 200, body: { policy } };
  }

  return { status: 404, body: { error: "NO_ROUTE" } };
}

export function quietForStudent(schools: SchoolStore, studentId: string, now = nowDate()): boolean {
  const st = schools.schoolStudentByUserId(studentId);
  if (!st) return false;
  const mode = ageModeOf({ ageBand: st.ageBand });
  if (mode === "adult") return false;
  const policy = capPolicy(mode, schools.childPolicyOf(studentId));
  const region = schools.schoolById(st.schoolId)?.region;
  return inQuietHours(policy.quietFrom, policy.quietTo, now, SCHOOL_TZ[region ?? ""] ?? "UTC");
}
