-- C-4: signed Studio packages bound to course lessons
CREATE TABLE lesson_packages (
  id              uuid PRIMARY KEY,
  course_id       uuid NOT NULL REFERENCES courses(id),
  lesson_id       uuid NOT NULL REFERENCES lessons(id),
  package_uri     text NOT NULL,
  manifest_sha256 text NOT NULL,
  signature       text NOT NULL,
  uploaded_by     uuid NOT NULL REFERENCES users(id),
  uploaded_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_packages_course ON lesson_packages (course_id);
