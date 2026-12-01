-- 0071_unit_cards_activation.sql — V-card: collectible knowledge cards gain an
-- activation gradation (1..10 battle-mastery tiers). Each tier is cleared by
-- answering a harder question type; correct → level up, 2 consecutive wrong →
-- drop one level (soft). A failed card rests (cooldown) until the next battle.
--
-- Columns are additive and defaulted so existing unit_cards rows keep working
-- (activation starts at tier 1).

ALTER TABLE unit_cards
  ADD COLUMN IF NOT EXISTS activation_level INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS failure_streak INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS resting_until BIGINT;

-- sanity: activation tier is always 1..10
ALTER TABLE unit_cards
  DROP CONSTRAINT IF EXISTS unit_cards_activation_level_check;
ALTER TABLE unit_cards
  ADD CONSTRAINT unit_cards_activation_level_check
  CHECK (activation_level >= 1 AND activation_level <= 10);

CREATE INDEX IF NOT EXISTS unit_cards_resting ON unit_cards (user_id, resting_until)
  WHERE resting_until IS NOT NULL;
