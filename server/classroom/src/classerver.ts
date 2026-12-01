/**
 * S-2 class server (реш. 247 / ADR-S D3/D8): LAN API for the classroom,
 * device pairing, signed package intake, asymmetric sync.
 * - Pairing: teacher shows a one-time code on the server; PC presents it and
 *   registers its pubkey fingerprint → device token (hash-stored). mDNS is
 *   discovery-only; the key + fingerprint is what the PC trusts (TLS is
 *   deployment-level; on dev the pairing handshake is modelled).
 * - Packages: Ed25519-verified before store; bundles/{version}/ + signed
 *   `latest` manifest; rollback only to signed versions.
 * - Sync: content flows DOWN freely; UP only anonymized aggregates — student
 *   data leaves only under school.contractFlags (syncStudentData /
 *   homeWebAccess minimal set). Progress is an append-only event journal
 *   merged by union — offline-PC clocks are unreliable (no last-write-wins).
 */
import { createHash, createPublicKey, generateKeyPairSync, randomBytes, sign as cryptoSign, verify as cryptoVerify } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { uuid } from "./auth";
import type { School, SchoolStore } from "./schools";

export interface Device {
  id: string; name: string; pubkeyFingerprint: string;
  tokenHash: string; pairedAt: number; lastSeenAt: number;
}
export interface PairingCode { codeHash: string; byUserId: string; expiresAt: number; usedAt: number | null }
export interface PackageBundle {
  id: string; version: string; packageUri: string; manifest: Record<string, unknown>;
  keyId: string; signature: string; uploadedBy: string; uploadedAt: number;
  seq?: number; // monotonic accept counter (ADR-S D3) — assigned by the store
}
/** Numeric compare of version strings: digit groups ordered lexicographically
 *  ("v10" > "v9"); non-digit parts break ties lexically. Reject non-parseable. */
export const versionCmp = (a: string, b: string): number => {
  const pa = a.match(/\d+|\D+/g) ?? [], pb = b.match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "", y = pb[i] ?? "";
    const nx = Number(x), ny = Number(y);
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) { if (nx !== ny) return nx - ny; continue; }
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
};
export interface SyncEvent {
  id: string; studentId: string; courseId: string; lessonId: string;
  kind: string; at: number; deviceId: string;
  data?: unknown; // DEBT S-6: event payload (e.g. mech_stats carries the local stats blob)
}
export interface ClassServerStore {
  putPairingCode(c: PairingCode): void;
  pairingCodeByHash(h: string): PairingCode | undefined;
  consumePairingCode(h: string): void;
  putDevice(d: Device): void;
  deviceByTokenHash(h: string): Device | undefined;
  devices(): Device[];
  putBundle(b: PackageBundle): void;
  bundleByVersion(v: string): PackageBundle | undefined;
  bundles(): PackageBundle[];
  latestVersion(): PackageBundle | undefined;
  addSyncEvent(e: SyncEvent): void;
  syncEvents(courseId?: string): SyncEvent[];
}

export function memClassServerStore(): ClassServerStore {
  const codes = new Map<string, PairingCode>();
  const devs = new Map<string, Device>();
  const tokenIdx = new Map<string, string>();
  const bnd = new Map<string, PackageBundle>();
  const events = new Map<string, SyncEvent>(); // dedupe by id — merge by union
  let seq = 0; // monotonic accept-order — 'latest' means highest accepted, not last uploaded (muse #80)
  return {
    putPairingCode: (c) => codes.set(c.codeHash, c),
    pairingCodeByHash: (h) => codes.get(h),
    consumePairingCode: (h) => { const c = codes.get(h); if (c) codes.set(h, { ...c, usedAt: Date.now() }); },
    putDevice: (d) => { devs.set(d.id, d); tokenIdx.set(d.tokenHash, d.id); },
    deviceByTokenHash: (h) => { const id = tokenIdx.get(h); return id ? devs.get(id) : undefined; },
    devices: () => [...devs.values()],
    putBundle: (b) => { if (!bnd.has(b.version)) { b.seq = ++seq; bnd.set(b.version, b); } }, // insert-only, matches PG on-conflict
    bundleByVersion: (v) => bnd.get(v),
    bundles: () => [...bnd.values()],
    latestVersion: () => [...bnd.values()].sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0))[0],
    addSyncEvent: (e) => { events.set(e.id, e); }, // append-only journal: same id = same event (union merge)
    syncEvents: (cid) => [...events.values()].filter((e) => !cid || e.courseId === cid),
  };
}

export const tokHash = (t: string) => createHash("sha256").update(t).digest("hex");

/**
 * Server identity (claude #80 🔴): the class server owns an Ed25519 keypair.
 * The PC learns `fingerprint` at pairing (TOFU — the teacher sees it on the
 * server screen and compares with what the PC shows). Every /classserver
 * response is signed (`x-server-fingerprint` + `x-server-signature` over the
 * body); a rogue device with a different key fails the check. In production
 * the same fingerprint pins the self-signed TLS cert.
 */
export interface ServerIdentity { privPem: string; pubDerB64: string; fingerprint: string }
/** Secrets panels (Replit, CI) often flatten a PEM: newlines become spaces or a
 *  literal "\n", or only the base64 body is pasted. Rebuild a valid PKCS#8 PEM. */
export function normalizeKeyPem(raw: string): string {
  const s = raw.trim().replace(/\\n/g, "\n");
  if (!s) return s;
  const m = /-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/.exec(s);
  const label = m ? m[1]! : "PRIVATE KEY";
  const body = (m ? m[2]! : s).replace(/[^A-Za-z0-9+/=]/g, "");
  if (!body) return s;
  return `-----BEGIN ${label}-----\n${body.match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----\n`;
}
export function serverIdentity(privPem?: string): ServerIdentity {
  let keyPem = normalizeKeyPem(privPem ?? process.env.CLASS_SERVER_PRIVATE_KEY ?? "");
  // muse #80: an ephemeral keypair means a restart orphans every paired PC (or
  // trains staff to ignore fingerprint mismatch — TOFU dead). Persist or fail.
  if (!keyPem) {
    const keyFile = process.env.CLASS_SERVER_KEY_FILE ?? "";
    if (keyFile && existsSync(keyFile)) keyPem = readFileSync(keyFile, "utf8");
    if (!keyPem) {
      if (process.env.NODE_ENV === "production" && !keyFile)
        throw new Error("CLASS_SERVER_PRIVATE_KEY or CLASS_SERVER_KEY_FILE required in production — ephemeral identity orphans paired PCs");
      const kp = generateKeyPairSync("ed25519");
      keyPem = kp.privateKey.export({ type: "pkcs8", format: "pem" }) as string;
      if (keyFile) {
        try { mkdirSync(dirname(keyFile), { recursive: true }); writeFileSync(keyFile, keyPem, { mode: 0o600 }); }
        catch (e) {
          if (process.env.NODE_ENV === "production")
            throw new Error(`cannot persist class-server key to ${keyFile}: ${(e as Error).message}`);
        }
      }
      // dev/test without a file: ephemeral identity is acceptable
    }
  }
  const pubDer = createPublicKey(keyPem).export({ type: "spki", format: "der" }) as Buffer;
  const pubDerB64 = Buffer.from(pubDer).toString("base64");
  return { privPem: keyPem, pubDerB64, fingerprint: createHash("sha256").update(pubDer).digest("hex") };
}
/** Sign `method|path|nonce|fingerprint|sha256(body)` — covers verb+route+request nonce so a captured response can't be replayed under another call (claude #80 🟡). */
export function signResponse(id: ServerIdentity, body: string, method = "", path = "", nonce = ""): string {
  return cryptoSign(null, Buffer.from(`${method}|${path}|${nonce}|${id.fingerprint}|${createHash("sha256").update(body).digest("hex")}`), id.privPem).toString("hex");
}
/** Challenge-response (claude #80 🔴): PC sends a random nonce BEFORE any credential request; the server signs `challenge|nonce` proving it holds the private key pinned at pairing. */
export function signChallenge(id: ServerIdentity, nonce: string): string {
  return cryptoSign(null, Buffer.from(`challenge|${nonce}`), id.privPem).toString("hex");
}
export function verifyChallenge(pubkeyB64: string, nonce: string, sigHex: string): boolean {
  try { return cryptoVerify(null, Buffer.from(`challenge|${nonce}`), createPublicKey({ key: Buffer.from(pubkeyB64, "base64"), format: "der", type: "spki" }), Buffer.from(sigHex, "hex")); }
  catch { return false; }
}
// muse #80: same unambiguous alphabet as first-login codes — [A-Z2-9], 8 chars = 2^40
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newPairingCode = () => [...randomBytes(8)].map((x) => CODE_ALPHABET[x % 32]).join("");
export const PAIRING_TTL_MS = 10 * 60_000;
export const PAIRING_MAX_ATTEMPTS = 5; // per-IP throttle on /classserver/pair (LAN students are inside the perimeter)
export const PAIRING_LOCK_MS = 10 * 60_000;

/** What may leave the school for the central server (ADR-S D5/D7). */
export function outboundManifest(school: School | undefined, events: SyncEvent[], students: { userId: string; classId: string; alias?: string; progress?: number }[]): Record<string, unknown> {
  const aggregates = {
    eventsTotal: events.length,
    byCourse: Object.fromEntries([...new Set(events.map((e) => e.courseId))].map((c) => [c, events.filter((e) => e.courseId === c).length])),
  };
  const out: Record<string, unknown> = { anonymized: aggregates };
  const flags = school?.contractFlags ?? {};
  if (flags.syncStudentData)
    out.studentData = { rosterSize: students.length, events: events.map((e) => e.id) };
  if (flags.homeWebAccess)
    // ADR-S D7 minimal home set: login key + alias + class + progress level — nothing else
    out.homeMinimalSet = students.map((s) => ({ userId: s.userId, alias: s.alias ?? "", classId: s.classId, progress: s.progress ?? 0 }));
  return out; // never contains names beyond the alias, emails, or raw student rows
}

/** allowlist of journal event kinds (muse #80 — the journal is progress truth) */
export const SYNC_EVENT_KINDS = new Set(["progress", "quiz", "quiz_pass", "project", "hero", "card", "lesson_done", "mechanic", "watch"]);
