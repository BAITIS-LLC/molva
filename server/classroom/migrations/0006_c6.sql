-- C-6: gamification — XP ledger, streaks, quests, FSRS review cards
CREATE TABLE xp_events (
  id      uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  kind    text NOT NULL,
  xp      integer NOT NULL CHECK (xp > 0),
  at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_xp_user ON xp_events (user_id);

CREATE TABLE streaks (
  user_id        uuid PRIMARY KEY REFERENCES users(id),
  current        integer NOT NULL DEFAULT 0,
  best           integer NOT NULL DEFAULT 0,
  freezes        integer NOT NULL DEFAULT 1,
  last_active_at timestamptz
);

CREATE TABLE quests (
  id      uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  kind    text NOT NULL,
  goal    integer NOT NULL,
  count   integer NOT NULL DEFAULT 0,
  done_at timestamptz
);

CREATE TABLE review_cards (
  id        uuid PRIMARY KEY,
  user_id   uuid NOT NULL REFERENCES users(id),
  course_id uuid NOT NULL REFERENCES courses(id),
  lesson_id uuid NOT NULL REFERENCES lessons(id),
  fsrs      jsonb NOT NULL  -- serialized ts-fsrs Card
);
CREATE INDEX idx_review_user ON review_cards (user_id);
