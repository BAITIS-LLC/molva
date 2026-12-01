-- 0063_merchant_campfire.sql — Knowledge Merchant ("Торговец Знаниями") & Interactive Campfire Rest ("Привал у костра")

CREATE TABLE IF NOT EXISTS merchant_daily_state (
  user_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  purchased_ids_json TEXT NOT NULL DEFAULT '[]',
  haggled_ids_json TEXT NOT NULL DEFAULT '[]',
  streak_freezes INTEGER NOT NULL DEFAULT 0,
  xp_boost_charges INTEGER NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, day_key)
);

CREATE TABLE IF NOT EXISTS campfire_rest_state (
  user_id TEXT PRIMARY KEY,
  last_rest_day TEXT,
  well_rested_charges INTEGER NOT NULL DEFAULT 0,
  mindful_breaks_count INTEGER NOT NULL DEFAULT 0,
  spark_streak INTEGER NOT NULL DEFAULT 0,
  last_mood TEXT,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS squad_campfire_stew (
  squad_id TEXT PRIMARY KEY,
  pot_coins INTEGER NOT NULL DEFAULT 0,
  target_coins INTEGER NOT NULL DEFAULT 45,
  contributors_json TEXT NOT NULL DEFAULT '[]',
  buff_active INTEGER NOT NULL DEFAULT 0,
  buff_kind TEXT NOT NULL DEFAULT 'raid_shield_boost',
  updated_at BIGINT NOT NULL
);
