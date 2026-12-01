import crypto from "node:crypto";
import { uuid } from "./auth";
import { canonicalize } from "./teacher";
import type { Course } from "./courses";
import type { ProgressStore } from "./progress";
import type { User } from "./store";

/**
 * R-3 course certificate — Ed25519-signed proof of completion. The same
 * asymmetric pattern as Studio packages (ADR-L2 D7): the server signs the
 * canonical payload, the verify page checks it against the published public
 * key — verification never needs the private key.
 *
 * Keys: env CERT_PRIVATE_PEM / CERT_PUBLIC_PEM in deploy; lazily generated
 * in-memory otherwise (dev/test — certs re-verify within the process).
 */
export interface CourseCertificate {
  id: string;
  courseId: string;
  userId: string;
  displayName: string;
  courseTitle: string;
  lessonsDone: number;
  issuedAt: number;
  keyId: string;
  signature: string; // hex Ed25519 over canonicalize(payload above)
}

/**
 * Trust keyring. The platform signs with ONE active key (its own, from
 * CERT_PRIVATE_PEM). Verification never takes a key from the request: it looks
 * the signer up by `keyId` here. Extra keys come from CERT_TRUSTED_KEYS_JSON —
 * a JSON array of `{publicKey, issuer?, status?, label?}`:
 *   - status "retired": a previous platform key after rotation — old cards and
 *     certificates still verify, nothing new is signed with it;
 *   - status "revoked": a compromised key — everything it signed is invalid;
 *   - issuer "school:<id>": a school-run issuer (local signing station). The
 *     platform can verify its cards but holds no private key to forge them.
 */
export type KeyStatus = "active" | "retired" | "revoked";
export interface TrustedKey {
  keyId: string;
  publicKey: string; // canonical SPKI PEM
  issuer: string;    // "platform" | "school:<id>" | other registered issuer id
  status: KeyStatus;
  label?: string;
}

interface SigningKey { publicKey: string; privateKey: string; keyId: string }
let cachedPair: SigningKey | null = null;
let cachedRing: Map<string, TrustedKey> | null = null;

/** keyId = first 16 hex of SHA-256 over the canonical SPKI PEM — stable across PEM formatting. */
export const keyIdOf = (publicKeyPem: string): string =>
  crypto.createHash("sha256").update(canonicalPublicPem(publicKeyPem)).digest("hex").slice(0, 16);

const canonicalPublicPem = (pem: string): string =>
  crypto.createPublicKey(pem.replace(/\\n/g, "\n")).export({ type: "spki", format: "pem" }).toString();

/**
 * Server signing key. In production CERT_PRIVATE_PEM is mandatory: an
 * ephemeral key would orphan every card and certificate on restart. The
 * public key is DERIVED from the private one; a CERT_PUBLIC_PEM that does not
 * match is a deploy error, not something to paper over.
 */
export function certKeyPair(): SigningKey {
  if (!cachedPair) {
    const envPriv = process.env.CERT_PRIVATE_PEM?.trim();
    const envPub = process.env.CERT_PUBLIC_PEM?.trim();
    if (!envPriv && process.env.NODE_ENV === "production")
      throw new Error("CERT_PRIVATE_PEM is required in production — an ephemeral signing key invalidates every card and certificate on restart");
    let privateKey: string, publicKey: string;
    if (envPriv) {
      const keyObj = crypto.createPrivateKey(envPriv.replace(/\\n/g, "\n"));
      if (keyObj.asymmetricKeyType !== "ed25519") throw new Error("CERT_PRIVATE_PEM must be an Ed25519 key");
      privateKey = keyObj.export({ type: "pkcs8", format: "pem" }).toString();
      publicKey = crypto.createPublicKey(keyObj).export({ type: "spki", format: "pem" }).toString();
      if (envPub && canonicalPublicPem(envPub) !== publicKey)
        throw new Error("CERT_PUBLIC_PEM does not match CERT_PRIVATE_PEM");
    } else {
      const pair = crypto.generateKeyPairSync("ed25519", {
        publicKeyEncoding: { format: "pem", type: "spki" },
        privateKeyEncoding: { format: "pem", type: "pkcs8" },
      });
      privateKey = pair.privateKey; publicKey = pair.publicKey;
    }
    cachedPair = { publicKey, privateKey, keyId: keyIdOf(publicKey) };
  }
  return cachedPair;
}

/** All keys this server trusts for verification (its own active key + CERT_TRUSTED_KEYS_JSON). */
export function trustedKeys(): TrustedKey[] {
  if (!cachedRing) {
    const ring = new Map<string, TrustedKey>();
    const raw = process.env.CERT_TRUSTED_KEYS_JSON?.trim();
    if (raw) {
      let list: unknown;
      try { list = JSON.parse(raw); } catch { throw new Error("CERT_TRUSTED_KEYS_JSON is not valid JSON"); }
      if (!Array.isArray(list)) throw new Error("CERT_TRUSTED_KEYS_JSON must be a JSON array");
      for (const e of list as Record<string, unknown>[]) {
        if (typeof e?.publicKey !== "string") throw new Error("CERT_TRUSTED_KEYS_JSON entry lacks publicKey");
        const publicKey = canonicalPublicPem(e.publicKey);
        if (crypto.createPublicKey(publicKey).asymmetricKeyType !== "ed25519") throw new Error("trusted keys must be Ed25519");
        const status: KeyStatus = e.status === "revoked" ? "revoked" : e.status === "active" ? "active" : "retired";
        const keyId = keyIdOf(publicKey);
        ring.set(keyId, {
          keyId, publicKey, status,
          issuer: typeof e.issuer === "string" && e.issuer ? e.issuer : "platform",
          ...(typeof e.label === "string" ? { label: e.label } : {}),
        });
      }
    }
    const own = certKeyPair();
    const listed = ring.get(own.keyId);
    // the running signing key cannot be marked revoked — refuse to boot instead
    if (listed?.status === "revoked") throw new Error("the active CERT_PRIVATE_PEM is listed as revoked in CERT_TRUSTED_KEYS_JSON");
    ring.set(own.keyId, { keyId: own.keyId, publicKey: own.publicKey, issuer: "platform", status: "active", label: listed?.label ?? "platform signing key" });
    cachedRing = ring;
  }
  return [...cachedRing.values()];
}

export const trustedKeyById = (keyId: string | undefined): TrustedKey | undefined =>
  keyId ? trustedKeys().find((k) => k.keyId === keyId) : undefined;

/** Verify an Ed25519 signature made by a key in the keyring. Never accepts caller-supplied keys. */
export function verifyWithKeyring(keyId: string | undefined, message: string, signatureHex: string | undefined):
  { ok: true; key: TrustedKey } | { ok: false; reason: "UNKNOWN_KEY" | "KEY_REVOKED" | "BAD_SIGNATURE"; key?: TrustedKey } {
  const key = trustedKeyById(keyId);
  if (!key) return { ok: false, reason: "UNKNOWN_KEY" };
  if (key.status === "revoked") return { ok: false, reason: "KEY_REVOKED", key };
  if (!signatureHex || !/^[0-9a-f]+$/i.test(signatureHex)) return { ok: false, reason: "BAD_SIGNATURE", key };
  try {
    return crypto.verify(null, Buffer.from(message), key.publicKey, Buffer.from(signatureHex, "hex"))
      ? { ok: true, key } : { ok: false, reason: "BAD_SIGNATURE", key };
  } catch {
    return { ok: false, reason: "BAD_SIGNATURE", key };
  }
}

/** Issuer id published in credentials. Must be a URL/DID the deployment controls. */
export const issuerId = (): string => process.env.CARD_ISSUER_ID?.trim() || "urn:saitory:issuer:platform";

/** Tests only: forget cached keys so env changes take effect. */
export function resetCertKeysForTests(): void { cachedPair = null; cachedRing = null; }

/** All lessons must be watched or passed — "skipped" does not complete a course. */
export function courseComplete(course: Course, progress: ProgressStore, userId: string): boolean {
  if (course.lessons.length === 0) return false;
  const ps = progress.byCourse(userId, course.id);
  return course.lessons.every((l) =>
    ps.some((p) => p.lessonId === l.id && (p.state === "watched" || p.state === "passed")));
}

const payloadOf = (c: Omit<CourseCertificate, "keyId" | "signature">) => canonicalize(c);

/** Issue (or return the existing) certificate for a completed course. */
export function issueCertificate(
  certs: CertStore,
  course: Course,
  user: User,
  progress: ProgressStore,
): CourseCertificate {
  const existing = certs.byCourseUser(course.id, user.id);
  if (existing) return existing;
  const done = progress.byCourse(user.id, course.id)
    .filter((p) => p.state === "watched" || p.state === "passed").length;
  const cert: Omit<CourseCertificate, "keyId" | "signature"> = {
    id: uuid(),
    courseId: course.id,
    userId: user.id,
    displayName: user.displayName,
    courseTitle: course.title,
    lessonsDone: done,
    issuedAt: Date.now(),
  };
  const { publicKey, privateKey, keyId } = certKeyPair();
  const signature = crypto
    .sign(null, Buffer.from(payloadOf(cert)), privateKey)
    .toString("hex");
  const full: CourseCertificate = { ...cert, keyId, signature };
  certs.put(full);
  return full;
}

/** Verify a certificate through the keyring (by its keyId) — the only check public endpoints use. */
export function verifyCertificateTrusted(cert: CourseCertificate): boolean {
  const { keyId, signature, ...payload } = cert;
  return verifyWithKeyring(keyId, payloadOf(payload), signature).ok;
}

/** Verify a certificate's signature against the given public key PEM. */
export function verifyCertificate(cert: CourseCertificate, publicKeyPem: string): boolean {
  const { keyId, signature, ...payload } = cert;
  void keyId;
  try {
    return crypto.verify(
      null,
      Buffer.from(payloadOf(payload)),
      publicKeyPem,
      Buffer.from(signature, "hex"),
    );
  } catch {
    return false; // malformed signature/key ⇒ invalid, never 500
  }
}

export interface CertStore {
  put(c: CourseCertificate): void;
  byId(id: string): CourseCertificate | undefined;
  byCourseUser(courseId: string, userId: string): CourseCertificate | undefined;
}

export function memCertStore(): CertStore {
  const m = new Map<string, CourseCertificate>();
  return {
    put: (c) => m.set(c.id, c),
    byId: (id) => m.get(id),
    byCourseUser: (courseId, userId) =>
      [...m.values()].find((c) => c.courseId === courseId && c.userId === userId),
  };
}
