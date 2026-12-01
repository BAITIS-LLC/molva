-- P-3 · exam: rubric criteria with a `critical` flag; passed iff
-- sum ≥ pass_score AND every critical criterion ≥ its minPass.

create table exams (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id),
  owner_user_id uuid not null references users(id),
  title text not null,
  criteria jsonb not null,          -- ExamCriterion[]: {id,label,max,critical?,minPass?}
  pass_score int not null check (pass_score > 0),
  created_at timestamptz not null default now()
);

create table exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id),
  user_id uuid not null references users(id),
  scores jsonb not null,            -- criterionId → clamped points
  total int not null,
  critical_failed jsonb not null default '[]',
  passed boolean not null,
  graded_at timestamptz not null default now()
);

create index on exam_attempts (exam_id, user_id, graded_at);
