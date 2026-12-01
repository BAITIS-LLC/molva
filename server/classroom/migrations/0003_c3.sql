-- C-3: student dashboard — per-lesson progress + badges
CREATE TABLE progress (
  id           uuid PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id),
  course_id    uuid NOT NULL REFERENCES courses(id),
  lesson_id    uuid NOT NULL REFERENCES lessons(id),
  state        text NOT NULL CHECK (state IN ('started','watched','passed','skipped')),
  quiz_score   numeric CHECK (quiz_score IS NULL OR (quiz_score >= 0 AND quiz_score <= 1)),
  position_sec integer NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, lesson_id)
);

CREATE TABLE badges (
  id         uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id),
  kind       text NOT NULL,
  course_id  uuid REFERENCES courses(id),
  earned_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, course_id)
);

CREATE INDEX idx_progress_user ON progress (user_id, course_id);
CREATE INDEX idx_badges_user ON badges (user_id);
