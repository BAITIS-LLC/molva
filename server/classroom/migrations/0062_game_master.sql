-- 0062_game_master.sql — Teacher Game Master Console:
-- Live Class Events (Random Event Wheel), Synchronous Live Class Arena, and Lesson Bottleneck Telemetry Buckets.

CREATE TABLE IF NOT EXISTS class_live_events (
  id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  class_id TEXT NOT NULL,
  event_kind TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  bonus_xp INT NOT NULL DEFAULT 20,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_class_live_events_class_id ON class_live_events(class_id, active);

CREATE TABLE IF NOT EXISTS class_arena_sessions (
  id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  class_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  boss_name TEXT NOT NULL,
  boss_max_hp INT NOT NULL,
  boss_hp INT NOT NULL,
  round_index INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_class_arena_sessions_class_id ON class_arena_sessions(class_id, created_at DESC);

CREATE TABLE IF NOT EXISTS lesson_telemetry_buckets (
  lesson_id TEXT NOT NULL,
  bucket_sec INT NOT NULL,
  pauses INT NOT NULL DEFAULT 0,
  rewinds INT NOT NULL DEFAULT 0,
  moment_fails INT NOT NULL DEFAULT 0,
  moment_passes INT NOT NULL DEFAULT 0,
  PRIMARY KEY (lesson_id, bucket_sec)
);
