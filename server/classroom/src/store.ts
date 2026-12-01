/**
 * C-1 store — ADR-L2 D2 tables (users/roles/consents/sessions) as an
 * in-memory implementation behind a `Store` interface. A Postgres driver
 * (migrations/0001_c1.sql) swaps in later without touching the API layer.
 * Self-registration stays 18+. Minors exist only on a school roster.
 * A parent is a real adult role linked to those children (ADR-FAMILY).
 */

export type Region = "eu" | "us" | "asia" | "in" | "mena" | "ru" | "global";
export type RoleKind = "student" | "teacher" | "teacher_pending" | "school_admin" | "platform_admin" | "sponsor" | "parent" | "league_moderator";
export type ConsentKind = "tos" | "data_processing" | "ai_usage";
export type CreatedVia = "email" | (string & {}); // "email" built-in; OIDC provider ids are open-ended

export interface User {
  id: string;
  regionCode: Region;
  email: string;
  displayName: string;
  birthYear: number; // always present — registration refuses without it (реш. 246)
  birthMonth: number | null; // null month ⇒ youngest reading for the age gate
  locale: string;
  createdVia: CreatedVia;
  passwordHash: string | null; // null for pure OIDC accounts
  status: "active" | "disabled";
  /** DEBT S-6: persistent accessibility setting — lifts mechanics deadlines.
   *  Set deliberately via PUT /me/accessibility, never per-request (a random
   *  client must not be able to waive a deadline on a single call). */
  accessibility?: boolean;
  /** Skins (ADR-SKINS): the picked skin id. Display only — no game, grade or certificate depends on it. */
  skin?: string;
  createdAt: number;
}

export interface Role {
  userId: string;
  kind: RoleKind;
  scope: Record<string, string>;
}

export interface Consent {
  id: string;
  subjectUserId: string;
  grantedByUserId: string; // self only — adults grant for themselves (реш. 246)
  kind: ConsentKind;
  grantedAt: number;
  revokedAt: number | null;
}

export interface Session {
  id: string;
  userId: string;
  tokenHash: string; // sha256 of the opaque token — never the token itself
  regionCode: Region;
  expiresAt: number;
  /** Set on an agent token. Empty/absent means a human session with the user's roles. */
  scopes?: string[];
}

/** OIDC identity binding: the (provider, sub) pair IS the account key — never
 *  the e-mail claim, which a provider may not verify or may hide entirely. */
export interface Identity { provider: string; sub: string; userId: string }
/** Server-issued OIDC nonce: one-time, short-lived, bound to a provider. */
export interface OidcNonce { nonce: string; provider: string; expiresAt: number; usedAt: number | null }

export interface Store {
  putUser(u: User): void;
  userByEmail(region: Region, email: string): User | undefined;
  userById(id: string): User | undefined;
  updateUser(u: User): void;
  putRole(r: Role): void;
  rolesOf(userId: string): Role[];
  rolesAll(): Role[];
  putConsent(c: Consent): void;
  activeConsents(subjectUserId: string, kind?: ConsentKind): Consent[];
  putSession(s: Session): void;
  sessionByTokenHash(h: string): Session | undefined;
  /** Drop one session by the hash of its bearer token. Logout must make the token fail closed. */
  deleteSession(tokenHash: string): void;
  putIdentity(i: Identity): void;
  identityOf(provider: string, sub: string): Identity | undefined;
  putOidcNonce(n: OidcNonce): void;
  oidcNonce(nonce: string): OidcNonce | undefined;
  /** mark a nonce consumed — one-time regardless of what the token turns out to be */
  consumeOidcNonce(nonce: string): void;
}

export function memStore(): Store {
  const users = new Map<string, User>();
  const emailIdx = new Map<string, string>(); // region|lower(email) -> id
  const roles: Role[] = [];
  const consents: Consent[] = [];
  const sessions = new Map<string, Session>();
  const identities = new Map<string, Identity>(); // provider|sub -> row
  const nonces = new Map<string, OidcNonce>();
  return {
    putUser(u) {
      users.set(u.id, u);
      // e-mail-credential and roster-created school accounts claim the index; OIDC users never do — their
      // address is an unverified claim and must never shadow a credential account
      // (claude #57)
      if (u.createdVia === "email" || u.createdVia === "school")
        emailIdx.set(`${u.regionCode}|${u.email.toLowerCase()}`, u.id);
    },
    userByEmail(region, email) {
      const id = emailIdx.get(`${region}|${email.toLowerCase()}`);
      return id ? users.get(id) : undefined;
    },
    userById: (id) => users.get(id),
    updateUser(u) {
      users.set(u.id, u);
    },
    putRole(r) {
      roles.push(r);
    },
    rolesOf: (userId) => roles.filter((r) => r.userId === userId),
    rolesAll: () => [...roles],
    putConsent(c) {
      consents.push(c);
    },
    activeConsents(subjectUserId, kind) {
      return consents.filter(
        (c) => c.subjectUserId === subjectUserId && c.revokedAt === null && (!kind || c.kind === kind),
      );
    },
    putSession(s) {
      sessions.set(s.tokenHash, s);
    },
    sessionByTokenHash: (h) => sessions.get(h),
    deleteSession(tokenHash) {
      sessions.delete(tokenHash);
    },
    putIdentity(i) {
      identities.set(`${i.provider}|${i.sub}`, i);
    },
    identityOf: (provider, sub) => identities.get(`${provider}|${sub}`),
    putOidcNonce(n) {
      nonces.set(n.nonce, n);
    },
    oidcNonce: (nonce) => nonces.get(nonce),
    consumeOidcNonce(nonce) {
      const n = nonces.get(nonce);
      if (n) n.usedAt = Date.now();
    },
  };
}
