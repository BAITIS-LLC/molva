/**
 * Skill cards (ADR-CARDS D11): what a learner can DO, measured on a standard
 * task — speed of an Unreal action, error-free code, typing, a creative brief
 * scored on a rubric. A skill card is a container of independent, separately
 * signed attestations; the verifier sees exactly who vouches for what:
 *
 *   tier 1 "measured"        — platform key: a staff-entered or platform-graded
 *                              measurement on the standard task (+ hardware class)
 *   tier 2 "school_verified" — a certified school's issuing station (key in the
 *                              keyring as `school:<id>`), offline, on video. Only
 *                              the video's SHA-256 leaves the school.
 *   tier 3 "examiner"        — an examiner's personal key + a delegation signed
 *                              by the skill's author (authors cannot meet every
 *                              learner face to face; they certify examiners)
 *   tier 4 "author"          — the course author's personal key, face to face
 *
 * Personal keys are generated on the author's / examiner's device; the platform
 * stores only the public key, so it cannot sign as them. Key registrations are
 * public (GET /verify/keys) so a swapped key would be visible.
 *
 * "Constant verification" is shown as FRESHNESS (when the last valid
 * attestation was made), never as silent downgrades: a school without power
 * for a month must not erase a learner's skill.
 */
import crypto, { createHash } from "node:crypto";
import { uuid } from "./auth";
import { certKeyPair, keyIdOf, verifyWithKeyring } from "./cert";
import { canonicalize } from "./teacher";

export type SkillKind = "engine_action" | "code_accuracy" | "typing" | "creative" | "other";
export type SkillMetric = "time_ms" | "error_count" | "wpm" | "rubric_score";
export type SkillTier = "measured" | "school_verified" | "examiner" | "author";
export const TIER_RANK: Record<SkillTier, number> = { measured: 1, school_verified: 2, examiner: 3, author: 4 };

export interface SkillDefinition {
  id: string;
  courseId: string;
  authorUserId: string;
  title: string;
  kind: SkillKind;
  standardTask: string;         // the exact task everyone is measured on
  environment: string;          // e.g. "Unreal 5.4, project template X"
  metric: SkillMetric;
  direction: "lower" | "higher"; // which way is better
  thresholds: { bronze: number; silver: number; gold: number };
  freshnessDays: number;
  createdAt: number;
}

export interface DelegationBody {
  type: "ExaminerDelegation";
  v: 1;
  authorUserId: string;
  examinerUserId: string;
  scope: { skillDefId?: string; courseId?: string };
  validFrom: number;
  validUntil: number;
}
export interface Delegation extends DelegationBody { keyId: string; signature: string }

export interface SkillAttestationBody {
  type: "SkillAttestation";
  v: 1;
  tier: SkillTier;
  skillDefId: string;
  subjectUserId: string;
  issuer: string;               // "platform" | "school:<id>" | "user:<userId>"
  value: number | null;         // on the definition's metric
  hardwareClass?: string;       // fairness: compare like with like
  environment: string;
  at: number;
  videoSha256?: string;         // school/examiner video stays local — only its hash
  delegation?: Delegation;      // examiner tier
  note?: string;
}
export interface SkillAttestation extends SkillAttestationBody { keyId: string; signature: string }

export interface SkillCard {
  id: string;
  userId: string;
  skillDefId: string;
  courseId: string;
  attestations: SkillAttestation[];
  createdAt: number;
}

export interface PersonalKey { keyId: string; userId: string; publicKey: string; label: string; status: "active" | "revoked"; registeredAt: number }

export interface SkillStore {
  putDef(d: SkillDefinition): void;
  def(id: string): SkillDefinition | undefined;
  defsOfCourse(courseId: string): SkillDefinition[];
  putCard(c: SkillCard): void;
  card(id: string): SkillCard | undefined;
  cardOf(userId: string, skillDefId: string): SkillCard | undefined;
  cardsOfUser(userId: string): SkillCard[];
  cardsOfDef(skillDefId: string): SkillCard[];
  putKey(k: PersonalKey): void;
  key(keyId: string): PersonalKey | undefined;
  keys(): PersonalKey[];
}

export const memSkillStore = (): SkillStore => {
  const defs = new Map<string, SkillDefinition>();
  const cards = new Map<string, SkillCard>();
  const keys = new Map<string, PersonalKey>();
  return {
    putDef: (d) => defs.set(d.id, d),
    def: (id) => defs.get(id),
    defsOfCourse: (c) => [...defs.values()].filter((d) => d.courseId === c),
    putCard: (c) => cards.set(c.id, c),
    card: (id) => cards.get(id),
    cardOf: (u, d) => [...cards.values()].find((c) => c.userId === u && c.skillDefId === d),
    cardsOfUser: (u) => [...cards.values()].filter((c) => c.userId === u),
    cardsOfDef: (d) => [...cards.values()].filter((c) => c.skillDefId === d),
    putKey: (k) => keys.set(k.keyId, k),
    key: (id) => keys.get(id),
    keys: () => [...keys.values()],
  };
};

const bodyOf = <T extends { keyId: string; signature: string }>(x: T): Omit<T, "keyId" | "signature"> => {
  const { keyId: _k, signature: _s, ...rest } = x;
  void _k; void _s;
  return rest;
};

/** Platform-signed tier-1 measurement. */
export function platformMeasurement(def: SkillDefinition, subjectUserId: string, value: number, hardwareClass: string, at = Date.now()): SkillAttestation {
  const body: SkillAttestationBody = {
    type: "SkillAttestation", v: 1, tier: "measured", skillDefId: def.id, subjectUserId, issuer: "platform",
    value, hardwareClass: hardwareClass.slice(0, 80), environment: def.environment, at,
  };
  const { privateKey, keyId } = certKeyPair();
  return { ...body, keyId, signature: crypto.sign(null, Buffer.from(canonicalize(body)), privateKey).toString("hex") };
}

/** Sign with a private key held OUTSIDE the platform (school station, author, examiner) — used by the CLI and tests. */
export function signExternally<T extends object>(body: T, privateKeyPem: string, publicKeyPem: string): T & { keyId: string; signature: string } {
  return { ...body, keyId: keyIdOf(publicKeyPem), signature: crypto.sign(null, Buffer.from(canonicalize(body)), privateKeyPem).toString("hex") };
}

const verifyPersonal = (store: SkillStore, keyId: string, message: string, signature: string):
  { ok: true; key: PersonalKey } | { ok: false; reason: string } => {
  const key = store.key(keyId);
  if (!key) return { ok: false, reason: "UNKNOWN_PERSONAL_KEY" };
  if (key.status !== "active") return { ok: false, reason: "PERSONAL_KEY_REVOKED" };
  try {
    return crypto.verify(null, Buffer.from(message), key.publicKey, Buffer.from(signature, "hex"))
      ? { ok: true, key } : { ok: false, reason: "BAD_SIGNATURE" };
  } catch { return { ok: false, reason: "BAD_SIGNATURE" }; }
};

export type AttestationVerdict = { valid: true; tier: SkillTier; issuer: string; at: number } | { valid: false; tier: SkillTier | "unknown"; reason: string };

/** Verify one attestation against a skill card. Keys come only from the keyring / personal-key registry. */
export function verifyAttestation(a: SkillAttestation, card: Pick<SkillCard, "userId" | "skillDefId">, def: SkillDefinition, store: SkillStore, now = Date.now()): AttestationVerdict {
  const tier = (a && TIER_RANK[a.tier as SkillTier]) ? a.tier : "unknown";
  if (!a || a.type !== "SkillAttestation" || a.v !== 1 || tier === "unknown") return { valid: false, tier: "unknown", reason: "MALFORMED" };
  if (a.subjectUserId !== card.userId) return { valid: false, tier, reason: "WRONG_SUBJECT" };
  if (a.skillDefId !== card.skillDefId) return { valid: false, tier, reason: "WRONG_SKILL" };
  if (!Number.isFinite(a.at) || a.at > now + 5 * 60_000) return { valid: false, tier, reason: "BAD_TIME" };
  const msg = canonicalize(bodyOf(a));
  if (a.tier === "measured" || a.tier === "school_verified") {
    const v = verifyWithKeyring(a.keyId, msg, a.signature);
    if (!v.ok) return { valid: false, tier, reason: v.reason };
    if (v.key.issuer !== a.issuer) return { valid: false, tier, reason: "ISSUER_MISMATCH" };
    if (a.tier === "measured" && v.key.issuer !== "platform") return { valid: false, tier, reason: "NOT_PLATFORM_KEY" };
    if (a.tier === "school_verified") {
      if (!v.key.issuer.startsWith("school:")) return { valid: false, tier, reason: "NOT_SCHOOL_KEY" };
      if (!a.videoSha256 || !/^[0-9a-f]{64}$/.test(a.videoSha256)) return { valid: false, tier, reason: "VIDEO_HASH_REQUIRED" };
    }
    return { valid: true, tier: a.tier, issuer: v.key.issuer, at: a.at };
  }
  const v = verifyPersonal(store, a.keyId, msg, a.signature);
  if (!v.ok) return { valid: false, tier, reason: v.reason };
  if (a.issuer !== `user:${v.key.userId}`) return { valid: false, tier, reason: "ISSUER_MISMATCH" };
  if (a.tier === "author") {
    if (v.key.userId !== def.authorUserId) return { valid: false, tier, reason: "NOT_SKILL_AUTHOR" };
    return { valid: true, tier: "author", issuer: a.issuer, at: a.at };
  }
  // examiner: the author must have delegated this examiner for this skill/course at that time
  const d = a.delegation;
  if (!d || d.type !== "ExaminerDelegation") return { valid: false, tier, reason: "DELEGATION_REQUIRED" };
  const dv = verifyPersonal(store, d.keyId, canonicalize(bodyOf(d)), d.signature);
  if (!dv.ok) return { valid: false, tier, reason: `DELEGATION_${dv.reason}` };
  if (dv.key.userId !== def.authorUserId || d.authorUserId !== def.authorUserId) return { valid: false, tier, reason: "DELEGATION_NOT_BY_AUTHOR" };
  if (d.examinerUserId !== v.key.userId) return { valid: false, tier, reason: "DELEGATION_OTHER_EXAMINER" };
  const inScope = (d.scope.skillDefId && d.scope.skillDefId === def.id) || (!d.scope.skillDefId && d.scope.courseId === def.courseId);
  if (!inScope) return { valid: false, tier, reason: "DELEGATION_OUT_OF_SCOPE" };
  if (a.at < d.validFrom || a.at > d.validUntil) return { valid: false, tier, reason: "DELEGATION_EXPIRED" };
  return { valid: true, tier: "examiner", issuer: a.issuer, at: a.at };
}

export type Medal = "gold" | "silver" | "bronze" | null;
export const medalFor = (def: SkillDefinition, value: number | null): Medal => {
  if (value === null) return null;
  const better = (x: number, t: number) => def.direction === "lower" ? x <= t : x >= t;
  return better(value, def.thresholds.gold) ? "gold" : better(value, def.thresholds.silver) ? "silver" : better(value, def.thresholds.bronze) ? "bronze" : null;
};

/** Full verdict for a skill card. */
export function skillCardView(card: SkillCard, def: SkillDefinition, store: SkillStore, opts: { revoked?: boolean; now?: number } = {}) {
  const now = opts.now ?? Date.now();
  const checked = card.attestations.map((a) => ({ attestation: a, verdict: verifyAttestation(a, card, def, store, now) }));
  const valid = checked.filter((c) => c.verdict.valid);
  const highest = valid.reduce<SkillTier | null>((t, c) => !t || TIER_RANK[c.attestation.tier] > TIER_RANK[t] ? c.attestation.tier : t, null);
  // the medal comes from the best value confirmed at the highest tier available
  const atTop = valid.filter((c) => c.attestation.tier === highest && c.attestation.value !== null);
  const values = atTop.map((c) => c.attestation.value!);
  const best = values.length ? (def.direction === "lower" ? Math.min(...values) : Math.max(...values)) : null;
  const lastAt = valid.length ? Math.max(...valid.map((c) => c.attestation.at)) : null;
  const ageDays = lastAt === null ? null : Math.floor((now - lastAt) / 86_400_000);
  // fairness: compare like with like — the learner's own best MEASURED value on a
  // hardware class against every other learner's best measured value on that class
  // (one value per learner; examiner/author values from another setting are not mixed in)
  const better = (x: number, y: number) => def.direction === "lower" ? x < y : x > y;
  const bestMeasured = (c: SkillCard, hc?: string) => {
    let b: { v: number; hc: string; at: number } | null = null;
    for (const a of c.attestations) {
      if (a.tier !== "measured" || a.value === null || !a.hardwareClass || (hc && a.hardwareClass !== hc)) continue;
      if (!verifyAttestation(a, c, def, store, now).valid) continue;
      if (!b || better(a.value, b.v) || (!hc && a.at > b.at && a.value === b.v)) b = { v: a.value, hc: a.hardwareClass, at: a.at };
    }
    return b;
  };
  let percentileOnSameHardware: number | null = null;
  const latestMeasured = [...valid].reverse().find((c) => c.attestation.tier === "measured" && c.attestation.hardwareClass);
  if (latestMeasured) {
    const hc = latestMeasured.attestation.hardwareClass!;
    const mine = bestMeasured(card, hc);
    const peers = store.cardsOfDef(def.id).filter((c) => c.id !== card.id).map((c) => bestMeasured(c, hc)).filter((x): x is NonNullable<typeof x> => !!x);
    if (mine && peers.length > 0) percentileOnSameHardware = Math.round(100 * peers.filter((p) => better(mine.v, p.v)).length / peers.length);
  }
  return {
    cardId: card.id,
    userId: card.userId,
    skill: { id: def.id, courseId: def.courseId, title: def.title, kind: def.kind, metric: def.metric, direction: def.direction, standardTask: def.standardTask, environment: def.environment },
    valid: !opts.revoked && highest !== null,
    revoked: !!opts.revoked,
    highestTier: highest,
    bestValue: best,
    medal: medalFor(def, best),
    lastConfirmedAt: lastAt,
    freshness: ageDays === null ? "none" : ageDays <= def.freshnessDays ? "fresh" : "stale",
    ageDays,
    percentileOnSameHardware,
    attestations: checked.map((c) => ({
      tier: c.attestation.tier, issuer: c.attestation.issuer, at: c.attestation.at, value: c.attestation.value,
      hardwareClass: c.attestation.hardwareClass ?? null, videoSha256: c.attestation.videoSha256 ?? null,
      valid: c.verdict.valid, reason: c.verdict.valid ? null : c.verdict.reason,
    })),
  };
}

/** Get or create the learner's card for a skill. */
export function cardFor(store: SkillStore, userId: string, def: SkillDefinition): SkillCard {
  const existing = store.cardOf(userId, def.id);
  if (existing) return existing;
  const card: SkillCard = {
    id: createHash("sha256").update(`skill|${userId}|${def.id}`).digest("hex").slice(0, 16),
    userId, skillDefId: def.id, courseId: def.courseId, attestations: [], createdAt: Date.now(),
  };
  store.putCard(card);
  return card;
}

export function newSkillDefinition(input: Omit<SkillDefinition, "id" | "createdAt">): SkillDefinition {
  return { ...input, id: uuid(), createdAt: Date.now() };
}

export const MAX_ATTESTATIONS_PER_CARD = 200;
