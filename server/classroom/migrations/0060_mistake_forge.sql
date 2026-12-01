-- V-13 «Кузница ошибок» (Mistake Forge): adaptive error remediation & scaffolding.
-- Tracks wrong answers across lesson moments, quizzes, boss raids, and dungeons
-- so students can reforge mistakes into +15 XP and raid battle items.
CREATE TABLE IF NOT EXISTS mistake_entries (
  id TEXT PRIMARY KEY,
  region TEXT NOT NULL DEFAULT 'in',
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  lesson_id TEXT,
  source TEXT NOT NULL, -- 'moment' | 'quiz' | 'raid' | 'dungeon'
  prompt TEXT NOT NULL,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  chosen_index INT NOT NULL DEFAULT 0,
  correct_index INT NOT NULL DEFAULT 0,
  hint TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  miss_count INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'resolved'
  created_at BIGINT NOT NULL,
  resolved_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_mistake_entries_user_status ON mistake_entries(user_id, status);
