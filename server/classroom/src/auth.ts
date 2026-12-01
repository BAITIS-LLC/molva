/**
 * C-1 auth — scrypt passwords, opaque hashed sessions, OIDC.
 * Self-registration is adults-only (18+). A minor never creates an account.
 * Adults may register as student, teacher (pending) or parent (ADR-FAMILY).
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Consent, Region, Role, Store, User } from "./store";
import { checkBaseConsent, type SchoolStore } from "./schools";

export const uuid = () => crypto.randomUUID();
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(pw, salt, 32).toString("hex");
  return `scrypt$${salt}$${key}`;
}
export function verifyPassword(pw: string, hash: string): boolean {
  const [, salt, key] = hash.split("$");
  if (!salt || !key) return false;
  const calc = scryptSync(pw, salt, 32);
  const real = Buffer.from(key, "hex");
  return calc.length === real.length && timingSafeEqual(calc, real);
}

/** Реш. 246: single threshold — 18 everywhere, no regional table. */
export const MIN_AGE = 18;

/** Age in whole months ≥ 18·12 required. Missing month ⇒ youngest reading (Dec). */
export function isUnder18(birthYear: number | null, birthMonth: number | null, now = Date.now()): boolean {
  if (birthYear === null) return true;
  const d = new Date(now);
  const m = birthMonth ?? 12;
  const ageMonths = (d.getUTCFullYear() - birthYear) * 12 + (d.getUTCMonth() + 1 - m);
  return ageMonths < MIN_AGE * 12;
}

/** Roles a user may pick at self-registration. teacher → pending review; school_admin is never self-assignable. */
const SELF_ROLES = new Set<Role["kind"]>(["student", "parent"]);
export function sanitizeRoles(requested: Role["kind"][] | undefined): Role["kind"][] {
  const out = new Set<Role["kind"]>();
  for (const r of requested ?? ["student"]) {
    if (SELF_ROLES.has(r)) out.add(r);
    else if (r === "teacher") out.add("teacher_pending"); // flagged: awaits school/admin verification
    else if (r === "school_admin" || r === "platform_admin") throw new Error("ROLE_FORBIDDEN");
    else throw new Error("ROLE_UNKNOWN");
  }
  if (out.size === 0) out.add("student");
  return [...out];
}

export interface RegisterInput {
  region: Region;
  email: string;
  displayName: string;
  password: string;
  birthYear: number | null;
  birthMonth?: number | null;
  locale?: string;
  roles?: Role["kind"][];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Field-level checks shared by the HTTP route and register(). */
export function registrationError(i: { email: unknown; displayName: unknown; birthYear: unknown }, now = Date.now()): { error: string; field: string } | null {
  const email = typeof i.email === "string" ? i.email.trim() : "";
  if (!EMAIL_RE.test(email) || email.length > 200) return { error: "BAD_EMAIL", field: "email" };
  const name = typeof i.displayName === "string" ? i.displayName.trim() : "";
  if (!name || name.length > 80 || /[<>]/.test(name)) return { error: "BAD_NAME", field: "displayName" };
  const yearNow = new Date(now).getUTCFullYear();
  if (i.birthYear === null || i.birthYear === undefined) return null; // AGE_RESTRICTED is decided by isUnder18
  if (typeof i.birthYear !== "number" || !Number.isInteger(i.birthYear) || i.birthYear < yearNow - 120 || i.birthYear > yearNow)
    return { error: "BAD_BIRTH_YEAR", field: "birthYear" };
  return null;
}

/** Register via e-mail. Adults only: no birthdate or <18 ⇒ AGE_RESTRICTED and
 *  NOTHING is persisted (no user row, no roles, no consents). */
export function register(store: Store, i: RegisterInput): User {
  const bad = registrationError(i);
  if (bad) throw new Error(bad.error);
  const email = i.email.trim().toLowerCase();
  const displayName = i.displayName.trim();
  if (store.userByEmail(i.region, email)) throw new Error("EMAIL_TAKEN");
  if (isUnder18(i.birthYear, i.birthMonth ?? null)) throw new Error("AGE_RESTRICTED");
  const roles = sanitizeRoles(i.roles);
  const user: User = {
    id: uuid(),
    regionCode: i.region,
    email,
    displayName,
    birthYear: i.birthYear!,
    birthMonth: i.birthMonth ?? null,
    locale: i.locale ?? "en",
    createdVia: "email",
    passwordHash: hashPassword(i.password),
    status: "active",
    createdAt: Date.now(),
  };
  store.putUser(user);
  for (const kind of roles) store.putRole({ userId: user.id, kind, scope: {} });
  store.putConsent({
    id: uuid(), subjectUserId: user.id, grantedByUserId: user.id,
    kind: "tos", grantedAt: Date.now(), revokedAt: null,
  });
  return user;
}

/** OIDC sign-in: the account key is (provider, sub) — never the e-mail claim
 *  (providers may not verify it and may hide it entirely). Linking to an
 *  existing e-mail account requires a provider-verified address AND the owner
 *  confirming with the account password (linkPassword). Birthdate is required
 *  for new accounts — providers don't always send it, so clients supply it. */
export function registerOidc(
  store: Store,
  i: Omit<RegisterInput, "password"> & { provider: string; sub: string; emailVerified?: boolean; linkPassword?: string },
): User {
  const bound = store.identityOf(i.provider, i.sub);
  if (bound) {
    const u = store.userById(bound.userId);
    if (u) return u;
  }
  // owner-confirmed link: verified e-mail + correct account password → bind sub
  if (i.emailVerified && i.linkPassword && i.email) {
    const owner = store.userByEmail(i.region, i.email);
    if (owner?.passwordHash && verifyPassword(i.linkPassword, owner.passwordHash)) {
      store.putIdentity({ provider: i.provider, sub: i.sub, userId: owner.id });
      return owner;
    }
    throw new Error("LINK_DENIED"); // asked to link, didn't prove ownership — never fall through to a fresh account silently
  }
  if (isUnder18(i.birthYear, i.birthMonth ?? null)) throw new Error("AGE_RESTRICTED");
  const user: User = {
    id: uuid(), regionCode: i.region, email: i.email, displayName: i.displayName,
    birthYear: i.birthYear!, birthMonth: i.birthMonth ?? null,
    locale: i.locale ?? "en", createdVia: i.provider,
    passwordHash: null, status: "active", createdAt: Date.now(),
  };
  store.putUser(user);
  store.putIdentity({ provider: i.provider, sub: i.sub, userId: user.id });
  for (const kind of sanitizeRoles(i.roles)) store.putRole({ userId: user.id, kind, scope: {} });
  store.putConsent({
    id: uuid(), subjectUserId: user.id, grantedByUserId: user.id,
    kind: "tos", grantedAt: Date.now(), revokedAt: null,
  });
  return user;
}

/**
 * Public projection of a User — never leaks passwordHash. `self` adds
 * private fields (e-mail, birthdate) visible only to the owner.
 */
export function publicUser(u: User, self: boolean) {
  const base = { id: u.id, displayName: u.displayName, regionCode: u.regionCode, status: u.status, createdVia: u.createdVia, locale: u.locale };
  return self ? { ...base, email: u.email, birthYear: u.birthYear, birthMonth: u.birthMonth, ...(u.skin ? { skin: u.skin } : {}) } : base;
}

/** Forget the bearer token. A later request with the same token is anonymous. */
export function revokeSession(store: Store, token: string): void {
  store.deleteSession(sha256(token));
}

export function issueSession(store: Store, user: User, region: Region, schools: SchoolStore, scopes?: string[]): { token: string; user: User } {
  if (schools) checkBaseConsent(schools, user); // one choke point — every login path gated (claude #79)

  const token = randomBytes(32).toString("hex");
  store.putSession({
    id: uuid(), userId: user.id, tokenHash: sha256(token),
    regionCode: region, expiresAt: Date.now() + 30 * 24 * 3600e3,
    ...(scopes?.length ? { scopes } : {}),
  });
  return { token, user };
}

export function sessionForToken(store: Store, token: string) {
  const s = store.sessionByTokenHash(sha256(token));
  if (!s || s.expiresAt < Date.now()) return undefined;
  return s;
}

/** An agent token may only touch the routes its scopes name. Human sessions have no scopes. */
export function agentMay(method: string, path: string, scopes: string[]): boolean {
  if (method === "GET" && (path === "/me" || path === "/courses" || path.startsWith("/courses/") || path === "/me/signing-keys")) return true;
  const writeCourse = method === "POST" && (path === "/courses" || /^\/courses\/[^/]+\/publish$/.test(path) || /^\/courses\/[^/]+\/packages$/.test(path) || /^\/courses\/[^/]+\/lessons\/[^/]+\/sidecar$/.test(path));
  const patchLesson = (method === "PATCH" || method === "PUT") && /^\/courses\/[^/]+\/lessons\/[^/]+$/.test(path);
  if (scopes.includes("course:write") && (writeCourse || patchLesson || (method === "POST" && path === "/me/signing-keys"))) return true;
  if (scopes.includes("package:write") && method === "POST" && (/^\/courses\/[^/]+\/packages$/.test(path) || /^\/courses\/[^/]+\/lessons\/[^/]+\/sidecar$/.test(path))) return true;
  return false;
}

export function login(store: Store, region: Region, email: string, password: string, schools: SchoolStore): { token: string; user: User } {
  const user = store.userByEmail(region, email);
  if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) throw new Error("BAD_CREDENTIALS");
  if (user.status === "disabled") throw new Error("ACCOUNT_DISABLED");
  return issueSession(store, user, region, schools);
}

export function userForToken(store: Store, token: string): User | undefined {
  const s = store.sessionByTokenHash(sha256(token));
  if (!s || s.expiresAt < Date.now()) return undefined;
  return store.userById(s.userId);
}
