-- 0075_unified_wallet_onboarding.sql
-- Launch Package 1: Smart 5-Pillar Navigation, Progressive Onboarding & Unified Cross-Module Wallet/Loop

CREATE TABLE IF NOT EXISTS unified_student_wallets (
  user_id TEXT PRIMARY KEY,
  coins INTEGER NOT NULL DEFAULT 120,
  reputation INTEGER NOT NULL DEFAULT 60,
  reputation_alchemy INTEGER NOT NULL DEFAULT 60,
  reputation_peer_review INTEGER NOT NULL DEFAULT 0,
  reputation_knowledge_relay INTEGER NOT NULL DEFAULT 0,
  reputation_squad_help INTEGER NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_progressive_onboarding (
  user_id TEXT PRIMARY KEY,
  completed_steps_json TEXT NOT NULL DEFAULT '[]',
  unlocked_tier INTEGER NOT NULL DEFAULT 1,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS cross_loop_sync_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_kind TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  coins_delta INTEGER NOT NULL DEFAULT 0,
  reputation_delta INTEGER NOT NULL DEFAULT 0,
  artifact_id TEXT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cross_loop_sync_events_user
  ON cross_loop_sync_events (user_id, created_at DESC);
