-- 0072_alchemy_crypto_cards_pets_gamification.sql
-- Package A:
--   A1. Ed25519 Cryptographically Signed Knowledge Cards (Open Badge 3.0 / W3C VC)
--   A2. Curriculum Sequence Combos & Skill Constellation Test-Out
--   A3. Mnemonic Alchemy, 10 Cognitive Magic Schools & Two-Currency Ethical Economy (Coins vs Reputation)
--   A4. Dual Companion Pets (Mastery Pet vs Mistake Pet Gatekeeper Boss) + Seasons, Tiered Leagues & Kind Streaks

-- A1: Cryptographic signature metadata on unit_cards
ALTER TABLE unit_cards
  ADD COLUMN IF NOT EXISTS key_id TEXT,
  ADD COLUMN IF NOT EXISTS signature TEXT,
  ADD COLUMN IF NOT EXISTS issued_at BIGINT,
  ADD COLUMN IF NOT EXISTS evidence_hash TEXT;

CREATE INDEX IF NOT EXISTS unit_cards_id_idx ON unit_cards (id);

-- A2: Curriculum Combo Chain state on raid_members
ALTER TABLE raid_members
  ADD COLUMN IF NOT EXISTS last_played_unit_id TEXT,
  ADD COLUMN IF NOT EXISTS combo_chain_count INTEGER NOT NULL DEFAULT 0;

-- A3: Ethical Two-Currency Wallet & Alchemist Status
CREATE TABLE IF NOT EXISTS alchemy_wallets (
  user_id TEXT PRIMARY KEY,
  coins INTEGER NOT NULL DEFAULT 120,
  reputation INTEGER NOT NULL DEFAULT 45,
  max_spell_slots INTEGER NOT NULL DEFAULT 3 CHECK (max_spell_slots >= 3 AND max_spell_slots <= 5),
  mana INTEGER NOT NULL DEFAULT 100,
  max_mana INTEGER NOT NULL DEFAULT 100,
  last_campfire_sleep_at BIGINT,
  shopkeeper_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at BIGINT NOT NULL
);

-- A3: Crafted Mnemonic Spells (10 Schools of Cognitive Magic + 7-day Forgetting Curve Decay)
CREATE TABLE IF NOT EXISTS alchemy_mnemonic_spells (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  school TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'ru',
  title TEXT NOT NULL,
  mnemonic_text TEXT NOT NULL,
  visual_cue TEXT NOT NULL DEFAULT '',
  equipped BOOLEAN NOT NULL DEFAULT FALSE,
  slot_index INTEGER,
  stability_pct INTEGER NOT NULL DEFAULT 100,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  last_recharged_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS alchemy_spells_user_idx ON alchemy_mnemonic_spells (user_id, equipped);

-- A3: Regional UGC Mnemonic Marketplace with Measured Retention Lift & Royalties
CREATE TABLE IF NOT EXISTS alchemy_market_listings (
  id TEXT PRIMARY KEY,
  spell_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  course_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  school TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'ru',
  title TEXT NOT NULL,
  mnemonic_text TEXT NOT NULL,
  visual_cue TEXT NOT NULL DEFAULT '',
  price_reputation INTEGER NOT NULL DEFAULT 10,
  downloads INTEGER NOT NULL DEFAULT 0,
  outcomes_total INTEGER NOT NULL DEFAULT 0,
  outcomes_retained INTEGER NOT NULL DEFAULT 0,
  retention_lift_pct INTEGER NOT NULL DEFAULT 0,
  royalties_earned INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS alchemy_market_unit_lang_idx ON alchemy_market_listings (unit_id, language);

-- A4: Dual Companion Pets (Mastery Pet vs Mistake Pet Gatekeeper Boss)
CREATE TABLE IF NOT EXISTS dual_pets_state (
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  mastery_stage TEXT NOT NULL DEFAULT 'baby',
  mastery_xp INTEGER NOT NULL DEFAULT 0,
  mastery_weakened BOOLEAN NOT NULL DEFAULT FALSE,
  mistake_stage TEXT NOT NULL DEFAULT 'calm',
  unresolved_mistakes INTEGER NOT NULL DEFAULT 0,
  blocking_expeditions BOOLEAN NOT NULL DEFAULT FALSE,
  boss_defeats INTEGER NOT NULL DEFAULT 0,
  trophy_cards JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, course_id)
);

-- A4: Seasons (6-10 weeks), Level-Tiered Leagues & Kind Streaks with Connectivity Shield
CREATE TABLE IF NOT EXISTS gamify_seasons (
  id TEXT PRIMARY KEY,
  title_ru TEXT NOT NULL,
  title_en TEXT NOT NULL,
  theme TEXT NOT NULL,
  starts_at BIGINT NOT NULL,
  ends_at BIGINT NOT NULL,
  community_goal_xp INTEGER NOT NULL DEFAULT 50000,
  community_current_xp INTEGER NOT NULL DEFAULT 34200,
  chapters JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS tiered_league_members (
  user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'novice',
  season_id TEXT NOT NULL,
  weekly_xp INTEGER NOT NULL DEFAULT 0,
  reputation_earned INTEGER NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS kind_streaks (
  user_id TEXT PRIMARY KEY,
  weekly_target_days INTEGER NOT NULL DEFAULT 4,
  active_days_this_week JSONB NOT NULL DEFAULT '[]'::jsonb,
  weeks_completed INTEGER NOT NULL DEFAULT 1,
  connectivity_shield_active BOOLEAN NOT NULL DEFAULT TRUE,
  shield_saved_days INTEGER NOT NULL DEFAULT 0,
  commute_quests_completed JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at BIGINT NOT NULL
);
