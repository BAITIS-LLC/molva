/**
 * S-1 school model — реш. 247 / ADR-S. School as tenant: roster-created
 * accounts for minors (12–17) only via a school; self-registration stays 18+.
 * Parental consents are per-feature records (base/ai_usage/data_sync/messaging).
 * A parent account links to a roster child (ADR-FAMILY); there is no pending_consent status.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Region, User } from "./store";
import { memHomeworkStore, type HomeworkStore } from "./homework";

/** S-8 school-level reminder policy — muse #87 🟠: a REAL field on School (was an
 *  unreachable cast). Set by school_admin via PUT /schools/:id/reminder-policy,
 *  next to contract flags; overrides student prefs (реш. 247 п.5). */
export interface ReminderPolicy {
  allowed: boolean;          // school may disable reminders outright
  quietFrom?: string;        // school-wide quiet hours, "HH:MM" local
  quietTo?: string;
  maxPerDay?: number;        // school-level daily cap (default 3)
}

export interface ContractFlags {
  syncStudentData?: boolean;   // student roster/progress may leave for the central server
  homeWebAccess?: boolean;     // minimal set (login, alias, class, progress) may leave; web login from home
  requireBaseConsent?: boolean; // default ON for region "in": school account can't log in without base consent
  messaging?: boolean;          // C-8: in-class messaging + teacher↔student DM enabled by school contract
  peerMessaging?: boolean;      // classmates may message each other only when age mode and a parent also allow it
  abEnabled?: boolean;        // DEBT S-6: A/B experiment on minors is OFF unless the school explicitly enables it (pilot flag)
  demo?: boolean;             // synthetic demo world (seedDemo) — marks roster students as passwordless-demo personas under DEMO_MODE
}
export interface School { id: string; name: string; region: Region; contractFlags: ContractFlags; reminderPolicy?: ReminderPolicy; programs?: string[]; usePolicy?: { dailyLimitMin: number; breakAfterMin: number }; createdAt: number }
export interface ClassGroup { id: string; schoolId: string; name: string; teacherIds: string[]; courseIds: string[] }
export interface SchoolStudent {
  userId: string; schoolId: string; classId: string; ageBand: number;
  /** IN-1: the student's board program (CBSE/ICSE/state/NIOS) — set by the
   *  school or the class teacher; `null`/absent = no program yet. */
  program?: string | null;
  firstLoginCodeHash: string | null; firstLoginExpiresAt: number | null;
}
export type MessagingLevel = "off" | "teacher" | "class";
export interface GuardianLink {
  id: string;
  schoolId: string;
  studentUserId: string;
  parentUserId: string | null;
  inviteCodeHash: string | null;
  inviteExpiresAt: number | null;
  status: "pending" | "active";
  createdAt: number;
}
export interface ChildPolicy {
  studentUserId: string;
  messaging: MessagingLevel;
  aiTutor: boolean;
  avatarsSocial: boolean;
  quietFrom: string;
  quietTo: string;
  screenMinutes: number | null;
  updatedAt: number;
}
export type ParentalConsentKind = "base" | "ai_usage" | "data_sync" | "messaging";
export interface ParentalConsent {
  id: string; studentId: string; kind: ParentalConsentKind;
  fileUri: string | null; grantedByUserId: string; grantedAt: number; revokedAt: number | null;
}

export interface SchoolStore {
  putSchool(s: School): void;
  schoolById(id: string): School | undefined;
  schools(): School[];
  putClassGroup(g: ClassGroup): void;
  classGroupsOfSchool(schoolId: string): ClassGroup[];
  classGroupById(id: string): ClassGroup | undefined;
  putSchoolStudent(s: SchoolStudent): void;
  schoolStudentByUserId(userId: string): SchoolStudent | undefined;
  schoolStudentByCode(code: string): SchoolStudent | undefined;
  schoolStudentsOfSchool(schoolId: string): SchoolStudent[];
  putParentalConsent(c: ParentalConsent): void;
  parentalConsentsOf(studentId: string, kind?: ParentalConsentKind): ParentalConsent[];
  parentalConsentById(id: string): ParentalConsent | undefined;
  revokeParentalConsent(id: string): void;
  putGuardian(g: GuardianLink): void;
  guardiansOfStudent(studentId: string): GuardianLink[];
  guardiansOfParent(parentUserId: string): GuardianLink[];
  guardianByCode(code: string): GuardianLink | undefined;
  putChildPolicy(p: ChildPolicy): void;
  childPolicyOf(studentId: string): ChildPolicy | undefined;
  /** V-11 class homework (homework.ts) */
  homework: HomeworkStore;
}

export function memSchoolStore(): SchoolStore {
  const schools = new Map<string, School>();
  const classes = new Map<string, ClassGroup>();
  const students = new Map<string, SchoolStudent>();           // userId -> row
  const codeIdx = new Map<string, string>();                   // code -> userId
  const consents = new Map<string, ParentalConsent>();
  const guardians = new Map<string, GuardianLink>();
  const guardianCodes = new Map<string, string>();
  const policies = new Map<string, ChildPolicy>();
  return {
    homework: memHomeworkStore(),
    putSchool: (s) => { schools.set(s.id, s); },
    schoolById: (id) => schools.get(id),
    schools: () => [...schools.values()],
    putClassGroup: (g) => { classes.set(g.id, g); },
    classGroupsOfSchool: (sid) => [...classes.values()].filter((g) => g.schoolId === sid),
    classGroupById: (id) => classes.get(id),
    putSchoolStudent: (s) => {
      const prev = students.get(s.userId);
      if (prev?.firstLoginCodeHash) codeIdx.delete(prev.firstLoginCodeHash);
      students.set(s.userId, s);
      if (s.firstLoginCodeHash) codeIdx.set(s.firstLoginCodeHash, s.userId);
    },
    schoolStudentByUserId: (u) => students.get(u),
    schoolStudentByCode: (c) => {
      const u = codeIdx.get(codeHash(c));
      return u ? students.get(u) : undefined;
    },
    schoolStudentsOfSchool: (sid) => [...students.values()].filter((s) => s.schoolId === sid),
    putParentalConsent: (c) => { consents.set(c.id, c); },
    parentalConsentsOf: (st, kind) => [...consents.values()].filter((c) => c.studentId === st && (!kind || c.kind === kind)),
    parentalConsentById: (id) => consents.get(id),
    revokeParentalConsent: (id) => {
      const c = consents.get(id);
      if (c) consents.set(id, { ...c, revokedAt: Date.now() });
    },
    putGuardian: (g) => {
      const prev = guardians.get(g.id);
      if (prev?.inviteCodeHash) guardianCodes.delete(prev.inviteCodeHash);
      guardians.set(g.id, g);
      if (g.inviteCodeHash && g.status === "pending") guardianCodes.set(g.inviteCodeHash, g.id);
    },
    guardiansOfStudent: (id) => [...guardians.values()].filter((g) => g.studentUserId === id),
    guardiansOfParent: (id) => [...guardians.values()].filter((g) => g.parentUserId === id && g.status === "active"),
    guardianByCode: (code) => {
      const id = guardianCodes.get(codeHash(code));
      return id ? guardians.get(id) : undefined;
    },
    putChildPolicy: (p) => { policies.set(p.studentUserId, p); },
    childPolicyOf: (id) => policies.get(id),
  };
}

/** One-time 8-char first-login code, unambiguous alphabet (ADR-S D9-1). */
export const codeHash = (c: string) => createHash("sha256").update(c).digest("hex");
export const FIRST_LOGIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newFirstLoginCode(): string {
  const b = randomBytes(8);
  return [...b].map((x) => FIRST_LOGIN_ALPHABET[x % FIRST_LOGIN_ALPHABET.length]).join("");
}
export const FIRST_LOGIN_TTL_MS = 7 * 24 * 3600 * 1000; // 7 days

/** Is this consent requirement satisfied? */
export function hasActiveConsent(store: SchoolStore, studentId: string, kind: ParentalConsentKind): boolean {
  return store.parentalConsentsOf(studentId, kind).some((c) => c.revokedAt === null);
}

/** Login gate (ADR-S D7-3): school account + requireBaseConsent + no base record → refuse. */
export function checkBaseConsent(store: SchoolStore, user: User): void {
  const st = store.schoolStudentByUserId(user.id);
  if (!st) return; // self-registered adult — no gate
  const school = store.schoolById(st.schoolId);
  if (school?.contractFlags.requireBaseConsent && !hasActiveConsent(store, user.id, "base")) {
    throw new Error("CONSENT_REQUIRED");
  }
}

/** Staff check: school_admin or teacher scoped to the school. */
export function isSchoolStaff(roles: { kind: string; scope: Record<string, string> }[], schoolId: string): boolean {
  return roles.some((r) => (r.kind === "school_admin" || r.kind === "teacher") && r.scope.schoolId === schoolId);
}
