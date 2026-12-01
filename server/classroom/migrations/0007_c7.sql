-- C-7: study projects
CREATE TABLE projects (
  id         uuid PRIMARY KEY,
  course_id  uuid NOT NULL REFERENCES courses(id),
  owner_id   uuid NOT NULL REFERENCES users(id),
  title      text NOT NULL,
  brief      text NOT NULL,
  rubric     jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE submissions (
  id           uuid PRIMARY KEY,
  project_id   uuid NOT NULL REFERENCES projects(id),
  user_id      uuid NOT NULL REFERENCES users(id),
  artifact_uri text NOT NULL,
  note         text NOT NULL DEFAULT '',
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reviews (
  id            uuid PRIMARY KEY,
  submission_id uuid NOT NULL REFERENCES submissions(id),
  reviewer_id   uuid NOT NULL REFERENCES users(id),
  kind          text NOT NULL CHECK (kind IN ('teacher','peer')),
  scores        jsonb NOT NULL,
  comment       text NOT NULL DEFAULT '',
  reviewed_at   timestamptz NOT NULL DEFAULT now()
);
