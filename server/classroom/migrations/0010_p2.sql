-- P-2 · checkpoint gates between stages (pilot UE).
-- A gate caps a course section; later sections stay locked until the
-- student's submission for that gate is "accepted". "returned" = status
-- «на исправлении» with the teacher's note; resubmission inserts a new row
-- (optionally scoped to a part/участок).

create table gates (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id),
  after_section_id uuid not null references course_sections(id),
  title text not null
);

create table gate_submissions (
  id uuid primary key default gen_random_uuid(),
  gate_id uuid not null references gates(id),
  user_id uuid not null references users(id),
  part_id text,                              -- участок for partial resubmission
  artifact_uri text not null,
  status text not null default 'pending' check (status in ('pending','accepted','returned')),
  note text,                                 -- замечание when returned
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index on gate_submissions (gate_id, user_id, submitted_at);
