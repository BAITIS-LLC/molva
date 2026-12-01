/**
 * S-6/S-7/S-8/S-9/S-10 (реш. 247): RPG lesson loop, collectible cards,
 * reminders, simple language, offline projects.
 *
 * ⚠️ SCAFFOLDING (muse #83): these compact modules seed the S-5 stack so the
 * vertical slice compiles; the REAL implementations land in PRs #85–#88
 * (mechanics marks + tolerances, cards as knowledge units, motivational
 * reminders + quiet hours, readability scorer). Rules that must hold even in
 * scaffolding, per реш. 247: no gacha/random rarity, reminders opt-in,
 * no hardcoded glossary pretending to be a language engine.
 */
import crypto, { createHash } from "node:crypto";
import { certKeyPair, issuerId, trustedKeyById, verifyWithKeyring } from "./cert";
import { canonicalize } from "./teacher";

// ---- S-6 lesson mechanics: quest steps + XP rewards ----
export interface Quest { userId: string; lessonId: string; steps: ("watch" | "quiz" | "boss")[]; done: string[]; xp: number }
export const QUEST_STEPS = ["watch", "quiz", "boss"] as const;
export const STEP_XP = { watch: 10, quiz: 30, boss: 60 } as const;
export function advanceQuest(q: Quest, step: string): Quest | { error: string } {
  const next = QUEST_STEPS[q.done.length];
  if (step !== next) return { error: "WRONG_STEP" }; // steps in order — can't skip to boss
  if (!next) return { error: "QUEST_DONE" };
  return { ...q, done: [...q.done, step], xp: q.xp + STEP_XP[step as keyof typeof STEP_XP] };
}
export const newQuest = (userId: string, lessonId: string): Quest => ({ userId, lessonId, steps: [...QUEST_STEPS], done: [], xp: 0 });
export interface QuestStore { get(u: string, l: string): Quest; put(q: Quest): void }
export const memQuestStore = (): QuestStore => {
  const m = new Map<string, Quest>();
  const k = (u: string, l: string) => `${u}:${l}`;
  return { get: (u, l) => m.get(k(u, l)) ?? newQuest(u, l), put: (q) => m.set(k(q.userId, q.lessonId), q) };
};

// ---- S-7 collectible cards: deterministic drop on lesson completion ----
// muse #86: dead lottery code removed (cardFor/dropCard/Card) — hash-rarity can never return.
export interface CollectionStore {
  add(userId: string, c: UnitCard): void;
  addMany?(userId: string, cards: UnitCard[]): number;
  ofUser(userId: string): UnitCard[];
  byUnit(userId: string, unitId: string): UnitCard | undefined;
  replace(userId: string, c: UnitCard): void;
  byCardId?(cardId: string): UnitCard | undefined;
  allCards?(): UnitCard[];
}
export const memCollectionStore = (): CollectionStore => {
  const m = new Map<string, Map<string, UnitCard>>();
  const byId = new Map<string, { u: string; unitId: string }>();
  // Integrity gate. A signed card that fails verification is NEVER re-signed —
  // that would launder a hand-edited row into an "authentic" one. It is kept
  // (for audit), flagged and unusable until staff reissue it. An unsigned card
  // is sealed only when it is in fresh-drop state; an unsigned card with
  // progress is flagged too, unless the operator runs the one-time legacy
  // seal (CARD_LEGACY_SEAL=1) after migrating rows that predate signatures.
  const admit = (u: string, c: UnitCard): UnitCard => {
    const withUser: UnitCard = { ...c, userId: c.userId ?? u };
    if (withUser.integrity) return withUser;
    if (!withUser.signature) {
      const fresh = (withUser.activationLevel ?? 1) <= 1 && (withUser.mastery ?? 0) === 0 && withUser.rarity === "common";
      if (fresh || process.env.CARD_LEGACY_SEAL === "1") return signUnitCard(withUser, u, Date.now(), { k: "seal", at: Date.now(), lvl: withUser.activationLevel ?? 1, m: withUser.mastery ?? 0 });
      console.warn(`card integrity: ${withUser.id} (user ${u}) has progress but no signature — flagged`);
      return { ...withUser, integrity: { status: "invalid", reason: "UNSIGNED", at: Date.now() } };
    }
    const v = checkUnitCard(withUser);
    if (v.ok) return withUser;
    console.warn(`card integrity: ${withUser.id} (user ${u}) failed verification: ${v.reason} — flagged, not re-signed`);
    return { ...withUser, integrity: { status: "invalid", reason: v.reason, at: Date.now() } };
  };
  const add = (u: string, c: UnitCard) => {
    const s = m.get(u) ?? new Map();
    if (!s.has(c.unitId)) { const a = admit(u, c); s.set(c.unitId, a); byId.set(a.id, { u, unitId: a.unitId }); }
    m.set(u, s);
  };
  return {
    add,
    addMany: (u, cards) => {
      let added = 0;
      for (const card of cards) {
        if (m.get(u)?.has(card.unitId)) continue;
        add(u, card);
        added++;
      }
      return added;
    },
    ofUser: (u) => [...(m.get(u)?.values() ?? [])],
    byUnit: (u, id) => m.get(u)?.get(id),
    replace: (u, c) => {
      const s = m.get(u) ?? new Map();
      const a = admit(u, c);
      s.set(c.unitId, a);
      byId.set(a.id, { u, unitId: a.unitId });
      m.set(u, s);
    },
    // O(1): public verify endpoints must not scan every card in the platform
    byCardId: (cardId) => {
      const at = byId.get(cardId);
      return at ? m.get(at.u)?.get(at.unitId) : undefined;
    },
    allCards: () => {
      const out: UnitCard[] = [];
      for (const s of m.values()) {
        for (const c of s.values()) out.push(c);
      }
      return out;
    },
  };
};

// ---- S-8 reminders: per-student schedule prefs ----
export interface Reminder { userId: string; days: number[]; timeLocal: string; tzOffsetMin: number; enabled: boolean; quietFrom?: string; quietTo?: string }
export interface ReminderStore { get(u: string): Reminder; put(r: Reminder): void; logDelivery(userId: string, at: number): void; deliveriesSince(userId: string, sinceUtc: number): number }
export const memReminderStore = (): ReminderStore => {
  const m = new Map<string, Reminder>();
  const deliveries = new Map<string, number[]>(); // muse #87 🟠: real delivery journal — the daily cap can fire
  // muse #83: reminders are OPT-IN for a minor — enabled:false until the student turns them on
  return {
    get: (u) => m.get(u) ?? { userId: u, days: [1, 3, 5], timeLocal: "17:00", tzOffsetMin: 330, enabled: false }, put: (r) => m.set(r.userId, r), // IST default
    logDelivery: (u, at) => { const a = deliveries.get(u) ?? []; a.push(at); deliveries.set(u, a); },
    deliveriesSince: (u, since) => (deliveries.get(u) ?? []).filter((t) => t >= since).length,
  };
};
export function setReminder(r: Reminder, patch: Partial<Reminder>): Reminder | { error: string } {
  // 🔴 whitelist: patch must NOT carry identity/server fields — a client-sent
  // userId would retarget the write at another student's record (IDOR).
  const v: Reminder = {
    userId: r.userId,
    days: patch.days !== undefined ? patch.days : r.days,
    timeLocal: patch.timeLocal !== undefined ? patch.timeLocal : r.timeLocal,
    tzOffsetMin: patch.tzOffsetMin !== undefined ? patch.tzOffsetMin : r.tzOffsetMin,
    enabled: patch.enabled !== undefined ? patch.enabled : r.enabled,
  };
  const qf = patch.quietFrom !== undefined ? patch.quietFrom : r.quietFrom;
  const qt = patch.quietTo !== undefined ? patch.quietTo : r.quietTo;
  if (qf !== undefined) v.quietFrom = qf;
  if (qt !== undefined) v.quietTo = qt;
  const hhmm = /^\d{2}:\d{2}$/;
  if (!hhmm.test(v.timeLocal) || !Array.isArray(v.days) || v.days.some((d) => typeof d !== "number" || d < 0 || d > 6)) return { error: "BAD_REMINDER" }; // claude 🟡: days must be a number array — a string crashed .some → 500
  if ((v.quietFrom && !hhmm.test(v.quietFrom)) || (v.quietTo && !hhmm.test(v.quietTo))) return { error: "BAD_QUIET" };
  if ((v.quietFrom && !v.quietTo) || (!v.quietFrom && v.quietTo)) return { error: "BAD_QUIET" };
  return v;
}

// muse #88 🟡: stub `simplify` + 3-word GLOSS removed — the route runs simplifyRich.

// ---- S-10 offline projects: PC-side submissions ride the sync journal ----
export interface OfflineProject { id: string; deviceId: string; studentId: string; courseId: string; kind: string; payload: Record<string, unknown>; at: number }
export const isOfflineEvent = (e: { kind: string }) => e.kind === "project_submit";

// ===================== S-6 lesson mechanics (redo, claude #84) =====================
// Timeline marks: a lesson script carries marks; the PC/player runtime scores
// interactions. Local stats only; accessibility mode removes the timer.

export type MarkKind = "rhythm" | "keyword" | "clicker";
export interface LessonMark {
  id: string; atSec: number; kind: MarkKind;
  keyword?: string;          // expected word for kind=keyword
  windowSec?: number;        // override tolerance (default per kind)
  tapsRequired?: number;     // kind=clicker (default 5)
}
export interface MarkResult {
  markId: string; done: boolean; hit: boolean;
  deltaMs: number | null;    // rhythm timing error
  taps: number;              // clicker progress
  answeredAtSec: number | null;
}
export interface MechanicsRun { lessonId: string; variant: "control" | "mechanics"; results: Record<string, MarkResult>; finishedAtSec: number | null; lastTSec?: number }

export const TOLERANCE: Record<MarkKind, number> = { rhythm: 1.5, keyword: 6, clicker: 5 };

/** A/B switch: deterministic per (user, lesson) — no server experiment state. */
export function mechanicsVariant(userId: string, lessonId: string): "control" | "mechanics" {
  return createHash("sha256").update(`mech|${userId}|${lessonId}`).digest()[0]! % 2 === 0 ? "mechanics" : "control";
}

export function startRun(userId: string, lessonId: string, marks: LessonMark[]): MechanicsRun {
  return { lessonId, variant: mechanicsVariant(userId, lessonId), results: Object.fromEntries(marks.map((m) => [m.id, { markId: m.id, done: false, hit: false, deltaMs: null, taps: 0, answeredAtSec: null }])), finishedAtSec: null };
}

/** One player input at time tSec against mark m. accessibility removes the deadline.
 *  DEBT S-6: tSec is REQUIRED from the caller (the API 400s on a missing one —
 *  defaulting to m.atSec made "late" unreachable) and must not regress below
 *  the newest completed mark — otherwise a client could rewind time after a
 *  deadline expired. */
export function applyInput(run: MechanicsRun, m: LessonMark, input: { tapAtSec?: number; text?: string }, tSec: number, opts: { accessibility?: boolean } = {}): MechanicsRun | { error: string } {
  if (run.variant === "control") return run; // control arm: no mechanics recorded
  const r = run.results[m.id];
  if (!r) return { error: "NO_MARK" };
  if (r.done) return { error: "ALREADY_DONE" };
  if (tSec < (run.lastTSec ?? -Infinity)) return { error: "TSEC_REGRESSION" }; // DEBT: client-declared time can't rewind
  const win = m.windowSec ?? TOLERANCE[m.kind];
  const late = !opts.accessibility && tSec > m.atSec + win;
  const out = { ...r };
  switch (m.kind) {
    case "rhythm": {
      if (input.tapAtSec == null) return { error: "NEED_TAP" };
      out.deltaMs = Math.round((input.tapAtSec - m.atSec) * 1000);
      out.hit = Math.abs(input.tapAtSec - m.atSec) <= win && !late;
      out.done = true; out.answeredAtSec = input.tapAtSec;
      break;
    }
    case "keyword": {
      const want = (m.keyword ?? "").trim().toLowerCase();
      if (!want) return { error: "NO_KEYWORD" };
      out.hit = !late && (input.text ?? "").trim().toLowerCase() === want;
      out.done = true; out.answeredAtSec = tSec;
      break;
    }
    case "clicker": {
      if (input.tapAtSec == null) return { error: "NEED_TAP" };
      if (late) { out.done = true; out.hit = false; break; }
      if (input.tapAtSec < m.atSec - win || input.tapAtSec > m.atSec + win) { out.done = true; out.hit = false; break; } // tap outside window = miss
      out.taps += 1;
      const need = m.tapsRequired ?? 5;
      if (out.taps >= need) { out.done = true; out.hit = true; out.answeredAtSec = input.tapAtSec; }
      break;
    }
  }
  return { ...run, results: { ...run.results, [m.id]: out }, lastTSec: Math.max(run.lastTSec ?? -Infinity, tSec) };
}

/** Local stats — kept on the device, joins the sync journal as an event, never compared. */
export function mechStats(run: MechanicsRun): { marks: number; hits: number; accuracy: number; avgAbsDeltaMs: number | null } {
  const rs = Object.values(run.results).filter((r) => r.done);
  const hits = rs.filter((r) => r.hit).length;
  const deltas = rs.map((r) => r.deltaMs).filter((d): d is number => d != null).map(Math.abs);
  return {
    marks: rs.length, hits,
    accuracy: rs.length ? hits / rs.length : 0,
    avgAbsDeltaMs: deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null,
  };
}

/** Per-user mechanics run store (device-local in production; journal syncs the stats). */
export interface MechanicsStore { get(userId: string, lessonId: string): MechanicsRun | null; put(userId: string, run: MechanicsRun): void }
export const memMechanicsStore = (): MechanicsStore => {
  const m = new Map<string, MechanicsRun>();
  return { get: (u, l) => m.get(`${u}|${l}`) ?? null, put: (u, r) => m.set(`${u}|${r.lessonId}`, r) };
};

// ===================== S-7 collectible cards tied to knowledge units (redo) =====================
// Card = knowledge unit of the course + unified-style generated art («ИИ» mark).
// Rarity comes from unit mastery (FSRS-style repetition), never purchases.

export type CardRarity = "common" | "uncommon" | "rare" | "epic";

// ---- V-card: activation gradation (карточный баттлер знаний) ----
// Each card has an activation level 1..10. Activating a card in battle means
// answering a question whose difficulty matches the level. A correct answer
// levels the card up (stronger battle effect); a wrong answer increments the
// failure streak and, at 2 consecutive failures, drops the level by one
// (soft — never a single mistake, never below 1). A failed card rests until
// the next battle (cooldown), so it can't be replayed immediately.
export type QuestionType =
  | "truefalse"   // L1 — правда / нет
  | "choice2"     // L2 — 1 из 2
  | "choice3"     // L3 — 1 из 3
  | "choice4"     // L4
  | "choice5"     // L5
  | "choice6"     // L6
  | "freetext"    // L7 — написать правильный ответ
  | "fixerror"    // L8 — исправить ошибку в примере
  | "solve"       // L9 — решить пример
  | "riddle";     // L10 — загадка по теме
export const ACTIVATION_LEVELS: QuestionType[] = [
  "truefalse", "choice2", "choice3", "choice4", "choice5",
  "choice6", "freetext", "fixerror", "solve", "riddle",
];
export const MAX_ACTIVATION_LEVEL = ACTIVATION_LEVELS.length; // 10
export const FAILURES_TO_DROP = 2; // soft: 2 wrong in a row → drop 1 level

export interface UnitCard {
  id: string; unitId: string; courseId: string;
  userId?: string;           // card owner userId for verifiable credentials
  title: string;             // unit title — the card IS the knowledge unit
  rarity: CardRarity;
  mastery: number;           // FSRS-ish stability 0..100 → drives rarity
  stability: number;         // days between reviews grows with success
  lastReviewedAt: number | null;
  artSvg: string;            // generated, unified style, ИИ-marked
  droppedFrom: string;       // lessonId that produced the card
  templateId?: string;       // shared teacher-authored definition; progress stays personal
  // V-card activation gradation
  activationLevel: number;   // 1..10 — current battle-mastery tier
  failureStreak: number;     // consecutive wrong activations (soft-drop counter)
  restingUntil: number | null; // cooldown ts after a failed activation
  // A1: Ed25519 Verifiable Knowledge Card (Open Badge 3.0 / W3C VC)
  keyId?: string;
  signature?: string;        // hex Ed25519 over canonical signed payload
  issuedAt?: number;
  evidenceHash?: string;     // head of the evidence hash-chain (v2) — signed
  evidenceLog?: CardEvidenceEvent[]; // most recent events (≤ EVIDENCE_LOG_MAX) — recomputable to evidenceHash
  evidenceBase?: string;     // chain head before the first retained event (genesis when nothing was trimmed)
  integrity?: CardIntegrity; // set when the card failed verification — unusable, never re-signed
}

/** One step of how a card got its state. Chained: head = sha256(prev | canonical(event)). */
export interface CardEvidenceEvent {
  k: "drop" | "trophy" | "activate" | "review" | "template" | "seal" | "reissue";
  at: number;
  ok?: boolean;   // activation/review outcome
  lvl: number;    // activation level after the event
  m: number;      // mastery after the event
  src?: string;   // lesson / trophy source / template id / staff id
}
export interface CardIntegrity { status: "invalid"; reason: string; at: number }
export const EVIDENCE_LOG_MAX = 64;

const sha256 = (x: string) => createHash("sha256").update(x).digest("hex");
/** Chain genesis binds the chain to the card's identity and owner. */
export const evidenceGenesis = (c: { id: string; userId?: string | undefined; courseId: string; unitId: string }) =>
  sha256(`card-evidence:v2|${c.id}|${c.userId ?? "student"}|${c.courseId}|${c.unitId}`);
const evidenceStep = (prev: string, ev: CardEvidenceEvent) => sha256(`${prev}|${canonicalize(ev)}`);

/** Append an event to the card's evidence chain (pure). Legacy v1 cards start a fresh chain. */
export function appendEvidence(card: UnitCard, ev: CardEvidenceEvent): UnitCard {
  const hasChain = Array.isArray(card.evidenceLog) && !!card.evidenceHash;
  const genesis = evidenceGenesis(card);
  let base = hasChain ? (card.evidenceBase ?? genesis) : genesis;
  const prevHead = hasChain ? card.evidenceHash! : genesis;
  let log = [...(hasChain ? card.evidenceLog! : []), ev];
  while (log.length > EVIDENCE_LOG_MAX) { base = evidenceStep(base, log[0]!); log = log.slice(1); }
  return { ...card, evidenceLog: log, evidenceBase: base, evidenceHash: evidenceStep(prevHead, ev) };
}

/** Recompute the chain from base over the retained log. Untrimmed chains must start at genesis. */
export function checkEvidenceChain(card: Partial<UnitCard>): boolean {
  if (!Array.isArray(card.evidenceLog)) return true; // v1 card: no log, checked by the v1 digest instead
  if (!card.id || !card.courseId || !card.unitId || !card.evidenceHash) return false;
  const genesis = evidenceGenesis(card as UnitCard);
  const base = card.evidenceBase ?? genesis;
  if (card.evidenceLog.length < EVIDENCE_LOG_MAX && base !== genesis) return false; // nothing was trimmed → must be genesis
  let head = base;
  for (const ev of card.evidenceLog) head = evidenceStep(head, ev);
  const last = card.evidenceLog[card.evidenceLog.length - 1];
  // the log must also describe the card's signed state
  if (last && (last.lvl !== (card.activationLevel ?? 1) || last.m !== (card.mastery ?? 0))) return false;
  return head === card.evidenceHash;
}

export interface SignedUnitCardPayload {
  cardId: string;
  userId: string;
  courseId: string;
  unitId: string;
  title: string;
  rarity: CardRarity;
  activationLevel: number;
  mastery: number;
  evidenceHash: string;
  issuedAt: number;
}

/** Deterministic SHA-256 evidence digest binding the card's mastery, activation tier, and source lesson/raid. */
export function computeCardEvidenceHash(card: {
  id: string;
  userId?: string | undefined;
  courseId: string;
  unitId: string;
  activationLevel?: number | undefined;
  mastery?: number | undefined;
  stability?: number | undefined;
  droppedFrom?: string | undefined;
}): string {
  const userId = card.userId ?? "student";
  const lvl = card.activationLevel ?? 1;
  const mastery = Math.round((card.mastery ?? 0) * 100) / 100;
  return createHash("sha256")
    .update(
      `card-evidence:v1|${card.id}|${userId}|${card.courseId}|${card.unitId}|L${lvl}|M${mastery}|${card.droppedFrom ?? "lesson"}`,
    )
    .digest("hex");
}

/** Canonical signed payload for Ed25519 signing & verification. */
export function canonicalCardPayload(
  card: Partial<UnitCard> & { cardId?: string },
  userIdOverride?: string,
): SignedUnitCardPayload {
  const cardId = String(card.cardId ?? card.id ?? "");
  const userId = String(userIdOverride ?? card.userId ?? "student");
  const courseId = String(card.courseId ?? "");
  const unitId = String(card.unitId ?? "");
  const title = String(card.title ?? "");
  const rarity = (card.rarity ?? "common") as CardRarity;
  const activationLevel = Number(card.activationLevel ?? 1);
  const mastery = Number(card.mastery ?? 0);
  const issuedAt = Number(card.issuedAt ?? Date.now());
  const evidenceHash =
    card.evidenceHash ??
    computeCardEvidenceHash({
      id: cardId,
      userId,
      courseId,
      unitId,
      activationLevel,
      mastery,
      stability: card.stability,
      droppedFrom: card.droppedFrom,
    });
  return {
    cardId,
    userId,
    courseId,
    unitId,
    title,
    rarity,
    activationLevel,
    mastery,
    evidenceHash,
    issuedAt,
  };
}

/** Sign a UnitCard with the server's Ed25519 key. Appends `event` to the evidence
 *  chain first; a card with no chain yet gets a "seal" event. Refuses cards that
 *  failed verification — those are reissued explicitly by staff, never silently. */
export function signUnitCard(card: UnitCard, userIdOverride?: string, now = Date.now(), event?: CardEvidenceEvent): UnitCard {
  if (card.integrity) throw new Error("CARD_INTEGRITY: refusing to re-sign a card that failed verification");
  const userId = userIdOverride ?? card.userId ?? "student";
  let c: UnitCard = { ...card, userId };
  if (event) c = appendEvidence(c, event);
  else if (!Array.isArray(c.evidenceLog)) c = appendEvidence(c, { k: "seal", at: now, lvl: c.activationLevel ?? 1, m: c.mastery ?? 0 });
  const issuedAt = now;
  const payload: SignedUnitCardPayload = {
    cardId: c.id,
    userId,
    courseId: c.courseId,
    unitId: c.unitId,
    title: c.title,
    rarity: c.rarity,
    activationLevel: c.activationLevel ?? 1,
    mastery: c.mastery ?? 0,
    evidenceHash: c.evidenceHash!,
    issuedAt,
  };
  const { privateKey, keyId } = certKeyPair();
  const signature = crypto
    .sign(null, Buffer.from(canonicalize(payload)), privateKey)
    .toString("hex");
  return { ...c, keyId, signature, issuedAt };
}

export type CardCheckReason = "UNSIGNED" | "UNKNOWN_KEY" | "KEY_REVOKED" | "BAD_SIGNATURE" | "EVIDENCE_MISMATCH";

/** Full check: signature by a TRUSTED key (looked up by keyId — never supplied by the caller) + evidence chain. */
export function checkUnitCard(card: Partial<UnitCard> & { cardId?: string }):
  { ok: true; keyId: string; issuer: string } | { ok: false; reason: CardCheckReason } {
  if (!card || !card.signature || !card.evidenceHash || card.issuedAt === undefined) return { ok: false, reason: "UNSIGNED" };
  const payload = canonicalCardPayload(card);
  if (Array.isArray(card.evidenceLog)) {
    if (!checkEvidenceChain({ ...card, id: payload.cardId, userId: payload.userId })) return { ok: false, reason: "EVIDENCE_MISMATCH" };
  } else if (card.id && card.droppedFrom !== undefined) {
    // v1 cards (signed before the chain existed): the digest of the card's own fields
    const expected = computeCardEvidenceHash({
      id: payload.cardId, userId: payload.userId, courseId: payload.courseId, unitId: payload.unitId,
      activationLevel: payload.activationLevel, mastery: payload.mastery, droppedFrom: card.droppedFrom,
    });
    if (expected !== payload.evidenceHash) return { ok: false, reason: "EVIDENCE_MISMATCH" };
  }
  const v = verifyWithKeyring(card.keyId, canonicalize(payload), card.signature);
  return v.ok ? { ok: true, keyId: v.key.keyId, issuer: v.key.issuer } : { ok: false, reason: v.reason };
}

/** True when the card is signed by a trusted, non-revoked key and its evidence chain is intact. */
export function verifyUnitCard(card: Partial<UnitCard> & { cardId?: string }): boolean {
  return checkUnitCard(card).ok;
}

/** Build a W3C Verifiable Credential / Open Badge 3.0 view of a card. Trust comes
 *  only from the server keyring; `revocation` and the card's integrity flag are
 *  folded into the verdict. A valid result proves the card is authentic — NOT
 *  that whoever shows it owns it (that is what signed presentations are for). */
export function buildVerifiableCardCredential(
  card: Partial<UnitCard> & { cardId?: string },
  opts: { revocation?: { revokedAt: number; reason: string } | null | undefined } = {},
) {
  const check = checkUnitCard(card);
  const revoked = opts.revocation ?? null;
  const reason: string | null = card.integrity ? `INTEGRITY_${card.integrity.reason}`
    : !check.ok ? check.reason
    : revoked ? "CARD_REVOKED" : null;
  const valid = reason === null;
  const payload = canonicalCardPayload(card);
  const keyId = card.keyId ?? "";
  const key = trustedKeyById(keyId);
  const pub = key?.publicKey ?? "";
  const publicKeyFingerprint = pub ? createHash("sha256").update(pub).digest("hex").slice(0, 32) : "";
  const issuedIso = new Date(payload.issuedAt).toISOString();
  const issuer = !key || key.issuer === "platform" ? issuerId() : `urn:saitory:issuer:${key.issuer}`;

  return {
    valid,
    status: valid ? "VERIFIED_AUTHENTIC" : revoked && reason === "CARD_REVOKED" ? "REVOKED" : "TAMPERED_OR_INVALID",
    reason,
    keyId,
    keyStatus: key?.status ?? "unknown",
    issuer,
    publicKeyFingerprint,
    publicKey: pub,
    payload,
    revocation: revoked ? { revokedAt: revoked.revokedAt } : null, // the reason may name a child — never public
    holderBinding: "A valid card proves the card is authentic, not that the person showing it owns it. Ask the learner for a signed presentation (POST /cards/:id/present) bound to your nonce.",
    antiForgeryProof: {
      algorithm: "Ed25519",
      canonicalDigestSha256: createHash("sha256").update(canonicalize(payload)).digest("hex"),
      evidenceHash: payload.evidenceHash,
      evidenceEvents: Array.isArray(card.evidenceLog) ? card.evidenceLog.length : 0,
      signatureHex: card.signature ?? "",
      tamperDetected: !valid && !revoked,
      noteRu: valid
        ? "Подпись Ed25519 доверенного ключа подтверждена, цепочка доказательств цела."
        : revoked && reason === "CARD_REVOKED"
          ? "Карточка отозвана."
          : "ВНИМАНИЕ: подпись, ключ или цепочка доказательств карточки не прошли проверку.",
    },
    verifiableCredential: {
      "@context": [
        "https://www.w3.org/ns/credentials/v2",
        "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json",
      ],
      id: `urn:saitory:card:${payload.cardId}`,
      type: ["VerifiableCredential", "OpenBadgeCredential", "KnowledgeCard"],
      issuer: {
        id: issuer,
        type: ["Profile"],
        name: "Knowledge Authority",
      },
      validFrom: issuedIso,
      credentialSubject: {
        id: `urn:saitory:learner:${payload.userId}`,
        type: ["AchievementSubject"],
        achievement: {
          id: `urn:saitory:unit:${payload.courseId}:${payload.unitId}`,
          type: ["Achievement"],
          name: payload.title,
          description: `Подтверждённое освоение темы «${payload.title}»: уровень активации ${payload.activationLevel}/10 (${payload.rarity}, освоено на ${payload.mastery}%).`,
          criteria: {
            narrative: `Получено и прокачано через подтверждённые бои и интервальные повторения FSRS (evidenceHash: ${payload.evidenceHash}).`,
          },
        },
        extensions: {
          cardId: payload.cardId,
          courseId: payload.courseId,
          unitId: payload.unitId,
          rarity: payload.rarity,
          activationLevel: payload.activationLevel,
          mastery: payload.mastery,
          evidenceHash: payload.evidenceHash,
        },
      },
      proof: {
        type: "Ed25519Signature2020",
        created: issuedIso,
        verificationMethod: `${issuer}#${keyId}`,
        proofPurpose: "assertionMethod",
        proofValue: card.signature ?? "",
      },
    },
  };
}

/** Question type required to activate the card at its current level. */
export const questionTypeForLevel = (level: number): QuestionType =>
  ACTIVATION_LEVELS[Math.min(MAX_ACTIVATION_LEVEL, Math.max(1, level)) - 1]!;

/** Battle damage/effect magnitude grows with the activation tier. */
export const effectPower = (level: number): number => {
  const lvl = Math.min(MAX_ACTIVATION_LEVEL, Math.max(1, level));
  if (lvl <= 3) return 1;            // L1–3: light
  if (lvl <= 6) return 1;            // L4–6: light + rider (scout/extra)
  if (lvl <= 8) return 2;            // L7–8: heavy
  return 2;                          // L9–10: heavy + summon-creature rider
};
/** Whether the activation grants a combat rider (scout-hide / creature-summon). */
export const hasRider = (level: number): "scout" | "summon" | null => {
  const lvl = Math.min(MAX_ACTIVATION_LEVEL, Math.max(1, level));
  if (lvl >= 9) return "summon";
  if (lvl >= 4) return "scout";
  return null;
};

/**
 * Activate a card: the student answered its level question.
 *  - correct → level up (capped by the card definition), reset failure streak
 *  - wrong   → failureStreak++; if >= FAILURES_TO_DROP, drop one level (min 1)
 *              and reset streak; the card rests until `restUntil` (next battle).
 * Automatically re-signs the card with Ed25519 (`signUnitCard`) whenever it updates.
 * Returns the updated card. Mutates nothing (pure).
 */
export function activateCard(
  c: UnitCard,
  correct: boolean,
  now = Date.now(),
  restUntil: number | null = null,
  maxLevel = MAX_ACTIVATION_LEVEL,
): UnitCard {
  if (c.integrity) return c; // a flagged card does not level — callers refuse it first
  let level = c.activationLevel ?? 1;
  let streak = c.failureStreak ?? 0;
  let restingUntil = c.restingUntil ?? null;
  let mastery = c.mastery ?? 0;
  let rarity = c.rarity;
  if (correct) {
    level = Math.min(Math.max(1, maxLevel), level + 1);
    streak = 0;
    restingUntil = null;
    // Battle mastery progression promotes card rarity at key tiers (L4 uncommon, L7 rare, L10 epic)
    mastery = Math.min(100, Math.max(mastery, (level - 1) * 10));
    // rarity only rises: an authored epic template must not fall back to common
    rarity = higherRarity(c.rarity, rarityOf(mastery));
  } else {
    streak += 1;
    if (streak >= FAILURES_TO_DROP) {
      level = Math.max(1, level - 1);
      streak = 0;
    }
    restingUntil = restUntil ?? now; // callers pass the next-battle boundary
  }
  const artSvg = rarity === c.rarity ? c.artSvg : cardArt(c.unitId, c.title, rarity);
  const next: UnitCard = { ...c, activationLevel: level, failureStreak: streak, restingUntil, mastery, rarity, artSvg };
  return signUnitCard(next, c.userId, now, { k: "activate", at: now, ok: correct, lvl: level, m: mastery });
}

/** Clear cooldown fatigue on a resting card (e.g., via Campfire rest, Potion, or Hand Regroup). */
export function wakeCard(c: UnitCard): UnitCard {
  if (c.restingUntil === null) return c;
  return { ...c, restingUntil: null };
}

export const RARITY_TIERS: [number, CardRarity][] = [[0, "common"], [25, "uncommon"], [60, "rare"], [90, "epic"]];
export const rarityOf = (mastery: number): CardRarity =>
  [...RARITY_TIERS].reverse().find(([t]) => mastery >= t)?.[1] ?? "common";
const RARITY_ORDER: CardRarity[] = ["common", "uncommon", "rare", "epic"];
export const higherRarity = (a: CardRarity, b: CardRarity): CardRarity =>
  RARITY_ORDER.indexOf(a) >= RARITY_ORDER.indexOf(b) ? a : b;

const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** DEBT S-7: pluggable art model. A class-server operator ships a module via
 *  CARD_ART_MODEL_PATH exporting `render(unitId, title, rarity): string`
 *  (SVG or data-URI). Contract: model-produced art MUST carry the "ИИ" mark —
 *  AI-generated pictures are labelled per product rules. Without it the
 *  procedural SVG below stays (procedural = no model call, no mark needed). */
export interface CardArtModel { render(unitId: string, title: string, rarity: CardRarity): string }
let currentArtModel: CardArtModel | null = null;
export const setCardArtModel = (m: CardArtModel | null) => { currentArtModel = m; };
export const cardArtModel = () => currentArtModel;

/** Deterministic unified-style card art: seeded SVG placeholder. No "ИИ" mark —
 *  this art is procedural, not model-generated; the AI-picture label applies
 *  when a real model renders unit art (CARD_ART_MODEL_PATH, DEBT). */
export function cardArt(unitId: string, title: string, rarity: CardRarity): string {
  if (currentArtModel) return currentArtModel.render(unitId, title, rarity);
  const h = createHash("sha256").update(`art|${unitId}`).digest();
  const hue = h[0]! * 360 / 255;
  const sym = ["circle", "triangle", "diamond", "hex"][h[1]! % 4]!;
  const rarityColor = { common: "#9aa", uncommon: "#4caf50", rare: "#3d5afe", epic: "#aa00ff" }[rarity];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160"><rect width="120" height="160" rx="10" fill="hsl(${hue},45%,18%)"/><rect x="4" y="4" width="112" height="152" rx="8" fill="none" stroke="${rarityColor}" stroke-width="2"/><g fill="hsl(${hue},70%,60%)" transform="translate(60,68)">${sym === "circle" ? '<circle r="26"/>' : sym === "triangle" ? '<polygon points="0,-28 26,20 -26,20"/>' : sym === "diamond" ? '<polygon points="0,-30 24,0 0,30 -24,0"/>' : '<polygon points="26,0 13,22 -13,22 -26,0 -13,-22 13,-22"/>'}</g><text x="60" y="125" text-anchor="middle" font-size="11" fill="#eee" font-family="serif">${escXml(title.slice(0, 18))}</text><text x="60" y="145" text-anchor="middle" font-size="9" fill="#88f">${rarity}</text></svg>`;
}

/** Drop a card for a knowledge unit — deterministic which unit drops per (user, lesson), signed with Ed25519. */
export function unitCardDrop(userId: string, courseId: string, lessonId: string, unit: { id: string; title: string }, now = Date.now()): UnitCard {
  const mastery = 0;
  const rarity = rarityOf(mastery);
  const raw: UnitCard = {
    id: createHash("sha256").update(`card|${userId}|${unit.id}`).digest("hex").slice(0, 16),
    userId,
    unitId: unit.id, courseId, title: unit.title, rarity, mastery, stability: 1,
    lastReviewedAt: null, artSvg: cardArt(unit.id, unit.title, rarity), droppedFrom: lessonId,
    activationLevel: 1, failureStreak: 0, restingUntil: null,
  };
  return signUnitCard(raw, userId, now, { k: "drop", at: now, lvl: 1, m: mastery, src: lessonId });
}

/** A trophy card: like a drop, but with a fixed rarity/mastery/level. Art and the
 *  Ed25519 signature are produced AFTER the overrides, so the card verifies. */
export function trophyCard(
  userId: string, courseId: string, source: string, unit: { id: string; title: string },
  grade: { rarity: CardRarity; mastery: number; activationLevel?: number }, now = Date.now(),
): UnitCard {
  const base = unitCardDrop(userId, courseId, source, unit, now);
  const activationLevel = grade.activationLevel ?? base.activationLevel;
  const card: UnitCard = {
    ...base, rarity: grade.rarity, mastery: grade.mastery, activationLevel,
    artSvg: cardArt(unit.id, unit.title, grade.rarity),
  };
  return signUnitCard(card, userId, now, { k: "trophy", at: now, lvl: activationLevel, m: grade.mastery, src: source });
}

/** Drop a knowledge card into the student's collection. One card per unit — if the
 *  unit is already owned, nothing is added (returns {isNew:false}). Used by every
 *  card source: hero path, merchant scroll, dungeon rooms, homework, mistake forge. */
export function dropKnowledgeCard(
  collection: CollectionStore,
  userId: string,
  courseId: string,
  lessonId: string,
  unit: { id: string; title: string },
): { card: UnitCard; isNew: boolean } {
  const existing = collection.byUnit(userId, unit.id);
  if (existing) return { card: existing, isNew: false };
  const card = unitCardDrop(userId, courseId, lessonId, unit);
  collection.add(userId, card);
  return { card, isNew: true };
}

/** FSRS-lite: review grade grows stability+mastery (only), pushing rarity up. Grade 0-3 (again/hard/good/easy).
 *  muse #86 🟡: a review BEFORE its stability interval earns nothing — grade=3 spam
 *  can't hit epic in ~7 back-to-back repeats; mastery is real mastery. */
export function reviewUnitCard(c: UnitCard, grade: 0 | 1 | 2 | 3, now = Date.now()): UnitCard {
  if (c.integrity) return c;
  const dueAt = (c.lastReviewedAt ?? 0) + c.stability * 86_400_000;
  if (c.lastReviewedAt !== null && now < dueAt) return c; // early review — no mastery/stability gain
  const gain = [0.3, 1.2, 2.2, 3.5][grade]!;
  const stability = grade === 0 ? Math.max(1, c.stability * 0.5) : c.stability * gain; // lapse halves, never below 1d
  const mastery = Math.min(100, c.mastery + [2, 5, 9, 14][grade]!);
  const rarity = rarityOf(mastery);
  const updated: UnitCard = { ...c, stability, mastery, rarity, lastReviewedAt: now, artSvg: cardArt(c.unitId, c.title, rarity) };
  return signUnitCard(updated, c.userId, now, { k: "review", at: now, ok: grade > 0, lvl: c.activationLevel ?? 1, m: mastery });
}

// ===================== S-8 motivational reminders (redo) =====================
// Messages generated FROM PROGRESS, never pressuring; quiet hours; school-level policy.

export interface ReminderPrefs { userId: string; days: number[]; timeLocal: string; tzOffsetMin: number; enabled: boolean; quietFrom?: string; quietTo?: string }
export type ReminderTone = "first_greeting" | "celebrate" | "nudge" | "welcome_back" | "keep_going";
// muse #87: canonical type lives on the School model (schools.ts); alias kept for callers
import type { ReminderPolicy } from "./schools";
export type SchoolReminderPolicy = ReminderPolicy;

/** Template library — supportive only, no guilt/streak-shaming (реш. 247 tone). */
// "en" is the base language of the platform text: Russian in МОЛВА.
export const MESSAGE_TEMPLATES: Record<ReminderTone, { en: string; hi: string }[]> = {
  celebrate: [
    { en: "Готово: {thing}. Хорошая работа.", hi: "आपने {thing} पूरा किया — शाबाश!" },
    { en: "{thing} — пройдено. Ваш герой растёт.", hi: "{thing} हो गया। आपका नायक बढ़ रहा है।" },
  ],
  nudge: [
    { en: "Небольшой шаг сегодня? {thing} ждёт, когда вы будете готовы.", hi: "आज एक छोटा कदम? {thing} आपका इंतज़ार कर रहा है।" },
    { en: "Когда будете готовы, {thing} на месте.", hi: "जब आप तैयार हों, {thing} वहीं है।" },
  ],
  first_greeting: [
    { en: "Добро пожаловать! {thing} — ваш первый шаг, начинайте, когда будете готовы.", hi: "स्वागत है! {thing} आपका पहला कदम है — जब तैयार हों, शुरू करें।" },
  ],
  welcome_back: [
    { en: "С возвращением! {thing} там, где вы остановились.", hi: "वापसी पर स्वागत! {thing} वहीं है जहाँ आपने छोड़ा था।" },
  ],
  keep_going: [
    { en: "Вы в ударе — дальше {thing}, если захочется.", hi: "आप जोश में हैं — चाहें तो आगे {thing}।" },
  ],
};

export interface ProgressCtx { lastActiveAt: number; completedToday: number; nextLessonTitle: string | null; now: number }
/** Pick tone from progress — celebrate today, nudge after idle, welcome_back after 3+ days.
 *  muse #87 🟡: lastActiveAt=0 (brand-new student, zero progress) gets a first
 *  greeting — not "welcome back" after an infinite idle. */
export function pickTone(ctx: ProgressCtx): ReminderTone | null {
  if (ctx.lastActiveAt === 0 && ctx.completedToday === 0) return "first_greeting";
  const idleMs = ctx.now - ctx.lastActiveAt;
  if (ctx.completedToday > 0) return "celebrate";
  if (idleMs > 3 * 86400e3) return "welcome_back";
  if (idleMs > 86400e3) return "nudge";
  return "keep_going";
}

/** Deterministic template pick (no randomness in tests), filled with context. */
export function renderReminder(ctx: ProgressCtx, lang: "en" | "hi" = "en"): { tone: ReminderTone; text: string } | null {
  const tone = pickTone(ctx);
  if (!tone) return null;
  const tpl = MESSAGE_TEMPLATES[tone]![ctx.completedToday % MESSAGE_TEMPLATES[tone]!.length]!;
  return { tone, text: tpl[lang].replaceAll("{thing}", ctx.nextLessonTitle ?? "your lesson") };
}

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
/** Quiet hours: message suppressed inside [quietFrom, quietTo) local (school policy or user prefs). */
export function inQuietHours(localMin: number, from: string, to: string): boolean {
  const f = toMin(from), t = toMin(to);
  return f <= t ? localMin >= f && localMin < t : localMin >= f || localMin < t; // overnight window wraps
}

export interface LocalNow { min: number; weekday: number }
/** Decide whether a reminder may be sent NOW — school policy overrides user prefs.
 *  muse #87 🟠: really applies the schedule — the weekday must be in prefs.days and
 *  local time must have reached prefs.timeLocal; the cap counts real deliveries. */
export function reminderAllowed(prefs: ReminderPrefs, policy: SchoolReminderPolicy | null, local: LocalNow, sentToday: number): { ok: boolean; reason?: string } {
  if (!prefs.enabled) return { ok: false, reason: "disabled" };
  if (policy && !policy.allowed) return { ok: false, reason: "school_blocked" };
  if (!prefs.days.includes(local.weekday)) return { ok: false, reason: "not_today" };
  if (local.min < toMin(prefs.timeLocal)) return { ok: false, reason: "before_time" };
  const qf = policy?.quietFrom ?? prefs.quietFrom;
  const qt = policy?.quietTo ?? prefs.quietTo;
  if (qf && qt && inQuietHours(local.min, qf, qt)) return { ok: false, reason: "quiet_hours" };
  const cap = policy?.maxPerDay ?? 3;
  if (sentToday >= cap) return { ok: false, reason: "daily_cap" };
  return { ok: true };
}

// ===================== S-9 readability + real glossary (redo, claude #84) =====================
// Grade 6–7 readability scoring for Studio + EN/HI glossary built from course units.

/** Approximate syllables per word. EN: vowel-group heuristic. Devanagari (muse #88 🟡):
 *  akshara ≈ consonant not followed by halant (implicit 'a') + each independent vowel —
 *  so HI text gets real counts and dense_vocabulary can actually fire. */
export const syllables = (w: string): number => {
  if (/[\u0900-\u097F]/.test(w)) {
    const consonants = (w.match(/[\u0915-\u0939\u0958-\u095F]/g) ?? []).length;
    const halants = (w.match(/\u094D/g) ?? []).length;
    const vowels = (w.match(/[\u0904-\u0914\u0960-\u0961]/g) ?? []).length;
    return Math.max(1, consonants - halants + vowels);
  }
  return Math.max(1, (w.toLowerCase().match(/[aeiouy]+/g) ?? []).length - (/e$/.test(w) && w.length > 3 ? 1 : 0));
};

export interface SentenceScore { text: string; words: number; avgSyll: number; hard: boolean; reasons: string[] }
// muse #88 🟡: passive needs an aux + optional adverb(s) + an -ed/-en word; "is often" alone is NOT passive.
// The negative lookahead keeps an adverb word ("often" ends -en!) from counting as the participle.
const PASSIVE_ADV = "not|never|often|always|usually|sometimes|rarely|very|really|quite|just|still|even|now|then|soon|again|once|frequently|generally|normally|typically|mostly|mainly|partly|fully|completely|totally|entirely|widely|commonly|already";
const PASSIVE = new RegExp(`\\b(?:is|are|was|were|been|being|be|get|got|gets|getting)\\s+(?:(?:${PASSIVE_ADV})\\s+)*(?!${PASSIVE_ADV}\\b)[a-z]{3,}(?:ed|en)\\b`, "i");
/** Readability for grade 6–7 readers: hard = long sentence OR dense syllables OR passive-ish markers.
 *  cleanShare = fraction of clean sentences (muse #88 🟡: renamed from gradeFit — it is a share, not a grade estimate). */
export function readability(text: string): { cleanShare: number; hard: SentenceScore[]; sentences: SentenceScore[] } {
  const sentences = text.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean).map((t) => {
    const words = t.split(/\s+/).filter(Boolean);
    const avgSyll = words.length ? words.reduce((a, w) => a + syllables(w.replace(/[^\p{L}\p{N}'-]/gu, "")), 0) / words.length : 0;
    const reasons: string[] = [];
    if (words.length > 20) reasons.push("long_sentence");
    if (avgSyll > 1.9) reasons.push("dense_vocabulary");
    if (PASSIVE.test(t)) reasons.push("passive_voice");
    return { text: t, words: words.length, avgSyll: Math.round(avgSyll * 100) / 100, hard: reasons.length > 0, reasons };
  });
  const hard = sentences.filter((s) => s.hard);
  const cleanShare = sentences.length ? 1 - hard.length / sentences.length : 1;
  return { cleanShare: Math.round(cleanShare * 100) / 100, hard, sentences };
}

/** EN→HI mini-dictionary for frequent textbook terms (extensible, per-course merge). */
export const EN_HI: Record<string, string> = {
  photosynthesis: "प्रकाश संश्लेषण", chloroplast: "हरितलवक", energy: "ऊर्जा", fraction: "भिन्न",
  gravity: "गुरुत्वाकर्षण", cell: "कोशिका", molecule: "अणु", ecosystem: "पारिस्थितिकी तंत्र",
  democracy: "लोकतंत्र", revolution: "क्रांति", equation: "समीकरण", planet: "ग्रह",
};

/** Glossary built FROM COURSE UNITS — candidate terms = long/technical words + mistake terms.
 *  muse #88 🟠: a term's def is the sentence that CONTAINS the term (not the first
 *  summary sentence for every term); mistake lines contribute their ≥8-char term
 *  words, never the whole phrase. */
export function buildGlossary(units: { id: string; title: string; summary: string; mistakes?: string[]; hi?: { title?: string } }[]): { term: string; def: string; hi: string | null; unitId: string }[] {
  const out = new Map<string, { term: string; def: string; hi: string | null; unitId: string }>();
  for (const u of units) {
    // muse #88 🟡: don't duplicate the title word when summary repeats it —
    // the title+body junction otherwise produces "Photosynthesis Photosynthesis is…".
    const title = u.title.trim();
    const body = u.summary.trim().toLowerCase().startsWith(title.toLowerCase())
      ? u.summary.trim().slice(title.length).replace(/^[\s,;:\u2013\u2014-]+/, "")
      : u.summary;
    const text = `${title}. ${body}`;
    const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    const cand = new Set<string>(text.toLowerCase().match(/[a-z]{8,}/g) ?? []);
    for (const m of u.mistakes ?? []) for (const w of m.toLowerCase().match(/[a-z]{8,}/g) ?? []) cand.add(w);
    for (const t of cand) {
      if (out.has(t)) continue;
      const hit = sentences.find((s) => new RegExp(`\\b${t.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&")}\\b`, "i").test(s));
      if (!hit) continue; // the term must live in a real sentence — otherwise we cannot define it honestly
      if (!EN_HI[t] && !(u.hi?.title && title.toLowerCase().includes(t)) && !/[a-z]{10,}/.test(t)) continue; // keep only translatable or genuinely technical terms
      // DEBT #79: hi coverage comes from the unit's own translated title too —
      // a title-term surfaces its verified translation, not only the 12-word dict.
      const hi = EN_HI[t] ?? (u.hi?.title && title.toLowerCase().includes(t) ? u.hi.title : null);
      out.set(t, { term: t, def: hit.slice(0, 140), hi, unitId: u.id });
    }
  }
  return [...out.values()].sort((a, b) => a.term.localeCompare(b.term));
}

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** muse #88 🟠: a term surfaces when the text carries its WORD STEM — morphology
 *  (plural, compounds like "chloroplast-containing", -ed/-ing) is the norm, not an edge case.
 *  Multi-word terms require every word's stem to appear. */
const stemOf = (w: string): string => {
  const s = w.toLowerCase();
  if (s.endsWith("ies") && s.length > 5) return s.slice(0, -3) + "y";
  if (s.endsWith("es") && s.length > 4) return s.slice(0, -2);
  if (s.endsWith("s") && !s.endsWith("ss") && s.length > 3) return s.slice(0, -1);
  return s;
};
export function termHits(text: string, term: string): boolean {
  const words = term.toLowerCase().match(/[a-z\u0900-\u097F]+/g) ?? [];
  return words.length > 0 && words.every((w) => new RegExp(`\\b${escRe(stemOf(w))}[a-z]*`, "i").test(text));
}

/** simplify upgrade: readability-aware — split only the HARD sentences, glossary from units. */
export function simplifyRich(text: string, glossary: { term: string; def: string; hi: string | null }[]): { simple: string; cleanShare: number; hardSentences: string[]; glossary: { term: string; def: string; hi: string | null }[] } {
  const r = readability(text);
  const simple = r.sentences.map((s) => {
    if (!s.hard) return s.text;
    return s.text.split(/[,;]\s*|\s+(?:and|but|because|which|that)\s+/).map((x, i, a) => x.trim() + (i < a.length - 1 ? "." : "")).join(" ");
  }).join(" ");
  const used = glossary.filter((g) => termHits(text, g.term));
  return { simple, cleanShare: r.cleanShare, hardSentences: r.hard.map((s) => s.text), glossary: used };
}
