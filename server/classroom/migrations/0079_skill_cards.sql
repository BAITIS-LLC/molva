-- 0079_skill_cards.sql — skill cards with independently signed attestations
-- (platform / school station / examiner with author delegation / author),
-- and the public registry of authors' and examiners' personal keys.
CREATE TABLE IF NOT EXISTS skill_definitions (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  definition JSONB NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS skill_definitions_course ON skill_definitions (course_id);

CREATE TABLE IF NOT EXISTS skill_cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  skill_def_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  attestations JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  UNIQUE (user_id, skill_def_id)
);

CREATE TABLE IF NOT EXISTS personal_keys (
  key_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','revoked')),
  registered_at BIGINT NOT NULL
);
