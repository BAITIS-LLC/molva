-- 0078_ratings_sponsor.sql — ratings (growth / missions / teams) + sponsor role.
-- Sponsors see aggregates; named rows only for adults who opted in.
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_kind_check;
ALTER TABLE roles ADD CONSTRAINT roles_kind_check
  CHECK (kind IN ('student','teacher','teacher_pending','parent','school_admin','platform_admin','sponsor'));

CREATE TABLE IF NOT EXISTS rating_assessments (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  difficulty DOUBLE PRECISION NOT NULL,
  correct BOOLEAN NOT NULL,
  response_ms INTEGER,
  independent BOOLEAN NOT NULL,
  at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS rating_assessments_course ON rating_assessments (course_id, user_id);

CREATE TABLE IF NOT EXISTS rating_missions (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  team_key TEXT,
  quality INTEGER NOT NULL CHECK (quality BETWEEN 0 AND 100),
  at BIGINT NOT NULL,
  source TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rating_missions_course ON rating_missions (course_id);

CREATE TABLE IF NOT EXISTS talent_pool_optin (
  user_id TEXT PRIMARY KEY,
  opted_in_at BIGINT NOT NULL
);
