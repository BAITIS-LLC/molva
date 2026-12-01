/**
 * Knowledge-card trust layer (on top of rpg.ts signing):
 *  - revocation: a card proven to be earned dishonestly (or issued in error)
 *    is revoked for good — verification reports REVOKED and battles refuse it;
 *  - holder binding: a card JSON proves the card is authentic, not that the
 *    person showing it owns it. The owner asks the server for a short-lived
 *    PRESENTATION bound to the verifier's nonce and audience; anyone holding a
 *    forwarded card cannot produce one;
 *  - usability: one rule for "may this card act in a battle/review".
 * Keys are never taken from requests — everything checks against the keyring
 * in cert.ts.
 */
import crypto, { randomBytes } from "node:crypto";
import { certKeyPair, verifyWithKeyring } from "./cert";
import { canonicalize } from "./teacher";
import { canonicalCardPayload, checkUnitCard, type SignedUnitCardPayload, type UnitCard } from "./rpg";

// ---------------- revocation ----------------
export interface CardRevocation { cardId: string; revokedAt: number; revokedBy: string; reason: string }
export interface RevocationStore {
  put(r: CardRevocation): void;
  get(cardId: string): CardRevocation | undefined;
  all(): CardRevocation[];
}
export const memRevocationStore = (): RevocationStore => {
  const m = new Map<string, CardRevocation>();
  return {
    // revocation is permanent: the first record wins, a second revoke is a no-op
    put: (r) => { if (!m.has(r.cardId)) m.set(r.cardId, r); },
    get: (id) => m.get(id),
    all: () => [...m.values()],
  };
};
export const REVOKE_REASON_MAX = 500;

/** Why this card may not act right now (null = usable). */
export function cardUseFailure(card: UnitCard, revocations: RevocationStore | undefined): "CARD_INTEGRITY" | "CARD_REVOKED" | null {
  if (card.integrity) return "CARD_INTEGRITY";
  if (revocations?.get(card.id)) return "CARD_REVOKED";
  return null;
}

// ---------------- presentations ----------------
export const PRESENTATION_TTL_MS = 10 * 60_000;
export const PRESENTATION_TTL_MAX_MS = 24 * 3600_000;

export interface PresentationBody {
  type: "KnowledgeCardPresentation";
  v: 1;
  holder: { id: string; displayName: string };
  audience: string;        // who the learner is showing it to ("" = anyone)
  nonce: string;           // verifier-chosen challenge (server-generated if absent)
  issuedAt: number;
  expiresAt: number;
  card: SignedUnitCardPayload & { keyId: string; signature: string; evidenceLog?: NonNullable<UnitCard["evidenceLog"]>; evidenceBase?: string };
}
export interface CardPresentation extends PresentationBody { keyId: string; signature: string }

const bodyOf = (p: CardPresentation): PresentationBody => {
  const { keyId: _k, signature: _s, ...body } = p;
  void _k; void _s;
  return body;
};

/** Owner-only: wrap the current signed card into a presentation signed by the platform key. */
export function presentCard(
  card: UnitCard,
  holder: { id: string; displayName: string },
  opts: { audience?: string; nonce?: string; now?: number; ttlMs?: number } = {},
): CardPresentation {
  if (card.userId !== holder.id) throw new Error("NOT_CARD_OWNER");
  const now = opts.now ?? Date.now();
  const ttl = Math.min(PRESENTATION_TTL_MAX_MS, Math.max(60_000, opts.ttlMs ?? PRESENTATION_TTL_MS));
  const body: PresentationBody = {
    type: "KnowledgeCardPresentation",
    v: 1,
    holder: { id: holder.id, displayName: holder.displayName },
    audience: (opts.audience ?? "").slice(0, 200),
    nonce: (opts.nonce ?? randomBytes(16).toString("hex")).slice(0, 200),
    issuedAt: now,
    expiresAt: now + ttl,
    card: {
      ...canonicalCardPayload(card),
      keyId: card.keyId ?? "",
      signature: card.signature ?? "",
      ...(card.evidenceLog ? { evidenceLog: card.evidenceLog } : {}),
      ...(card.evidenceBase ? { evidenceBase: card.evidenceBase } : {}),
    },
  };
  const { privateKey, keyId } = certKeyPair();
  const signature = crypto.sign(null, Buffer.from(canonicalize(body)), privateKey).toString("hex");
  return { ...body, keyId, signature };
}

export type PresentationVerdict =
  | { valid: true; holder: { id: string; displayName: string }; card: PresentationBody["card"]; expiresAt: number }
  | { valid: false; reason: string };

/** Verify a presentation: platform signature, expiry, nonce/audience, embedded card, ownership, revocation. */
export function verifyPresentation(
  p: unknown,
  expect: { nonce?: string | undefined; audience?: string | undefined; now?: number },
  revocations: RevocationStore | undefined,
): PresentationVerdict {
  const pres = p as CardPresentation;
  if (!pres || typeof pres !== "object" || pres.type !== "KnowledgeCardPresentation" || pres.v !== 1 || !pres.card || !pres.holder)
    return { valid: false, reason: "MALFORMED" };
  const sig = verifyWithKeyring(pres.keyId, canonicalize(bodyOf(pres)), pres.signature);
  if (!sig.ok) return { valid: false, reason: `PRESENTATION_${sig.reason}` };
  if (sig.key.issuer !== "platform") return { valid: false, reason: "PRESENTATION_NOT_PLATFORM_SIGNED" };
  const now = expect.now ?? Date.now();
  if (now > pres.expiresAt) return { valid: false, reason: "EXPIRED" };
  if (pres.issuedAt > now + 60_000) return { valid: false, reason: "NOT_YET_VALID" };
  if (expect.nonce !== undefined && expect.nonce !== pres.nonce) return { valid: false, reason: "NONCE_MISMATCH" };
  if (expect.audience !== undefined && expect.audience !== pres.audience) return { valid: false, reason: "AUDIENCE_MISMATCH" };
  const c = pres.card;
  if (c.userId !== pres.holder.id) return { valid: false, reason: "HOLDER_MISMATCH" };
  const cardCheck = checkUnitCard({ ...c, id: c.cardId });
  if (!cardCheck.ok) return { valid: false, reason: `CARD_${cardCheck.reason}` };
  if (revocations?.get(c.cardId)) return { valid: false, reason: "CARD_REVOKED" };
  return { valid: true, holder: pres.holder, card: c, expiresAt: pres.expiresAt };
}
