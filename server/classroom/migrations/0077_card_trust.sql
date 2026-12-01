-- 0077_card_trust.sql — knowledge-card trust hardening.
--  * unit_cards: the evidence hash-chain (retained log + base) and the
--    integrity flag. Signature columns (key_id, signature, issued_at,
--    evidence_hash) already exist since 0072 but were never written; pg.ts
--    now persists them, so a restart no longer silently re-signs every card.
--  * card_revocations: permanent revocations, public by card id so offline
--    school servers can sync the list.
ALTER TABLE unit_cards
  ADD COLUMN IF NOT EXISTS evidence_log JSONB,
  ADD COLUMN IF NOT EXISTS evidence_base TEXT,
  ADD COLUMN IF NOT EXISTS integrity JSONB;

CREATE TABLE IF NOT EXISTS card_revocations (
  card_id TEXT PRIMARY KEY,
  revoked_at BIGINT NOT NULL,
  revoked_by TEXT NOT NULL,
  reason TEXT NOT NULL
);
