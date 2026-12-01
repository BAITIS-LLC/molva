-- V-11 «Домашка»: class assignments (from the course or the teacher's own) and
-- students' text answers to own assignments. Answers: author + class teacher
-- only; kept one school year.
create table if not exists hw_assignments (
  id uuid primary key,
  school_id uuid not null,
  class_id uuid not null,
  created_by_user_id uuid not null references users(id),
  kind text not null check (kind in ('lesson','quiz','review','custom')),
  title text not null default '',
  course_id uuid,
  lesson_id uuid,
  cards integer,
  task_text text,
  due_day date not null,
  reward text check (reward in ('potion','shield','insight')),
  created_at timestamptz not null default now()
);
create index if not exists hw_assignments_class_idx on hw_assignments (class_id);
create table if not exists hw_submissions (
  id uuid primary key,
  assignment_id uuid not null references hw_assignments(id) on delete cascade,
  user_id uuid not null references users(id),
  answer text not null,
  status text not null check (status in ('submitted','accepted','returned')),
  flagged boolean not null default false,
  teacher_comment text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (assignment_id, user_id)
);
