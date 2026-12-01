-- 0080_minigames.sql — spot-the-difference / find-the-errors puzzles built by
-- teachers from course screenshots. Images are content-addressed files in the
-- media store; difference regions (the answers) live only here, server-side.
CREATE TABLE IF NOT EXISTS spot_puzzles (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  puzzle JSONB NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS spot_puzzles_course ON spot_puzzles (course_id);

CREATE TABLE IF NOT EXISTS spot_attempts (
  puzzle_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  attempt JSONB NOT NULL,
  PRIMARY KEY (puzzle_id, user_id)
);
