-- 0061: Co-op Social RPG — JRPG Role Skill Trees, Squad SOS Beacon ("Маяк отряда") & Class Community Goals

CREATE TABLE IF NOT EXISTS hero_skill_trees (
  user_id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  role_id TEXT NOT NULL DEFAULT 'sage',
  unlocked_nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS squad_sos_beacons (
  id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  school_id TEXT NOT NULL,
  class_id TEXT NOT NULL,
  team_id TEXT,
  requester_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  lesson_id TEXT,
  topic TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  helper_id TEXT,
  assist_card_code TEXT,
  assist_note TEXT,
  created_at BIGINT NOT NULL,
  assisted_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_squad_sos_beacons_class ON squad_sos_beacons(class_id, created_at DESC);

CREATE TABLE IF NOT EXISTS class_community_goals (
  id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  school_id TEXT NOT NULL,
  class_id TEXT NOT NULL,
  title TEXT NOT NULL,
  target_xp INT NOT NULL,
  current_xp INT NOT NULL DEFAULT 0,
  reward_title TEXT NOT NULL,
  contributions JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_class_community_goals_class ON class_community_goals(class_id, created_at DESC);
