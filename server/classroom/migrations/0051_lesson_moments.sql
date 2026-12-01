-- V-6 «Плеер»: in-video moments (question / keyword / clicker / creature).
-- The moments live in the signed lesson package; answers are per student.
alter table lesson_packages add column if not exists moments jsonb;
create table if not exists moment_answers (
  user_id   uuid not null references users(id),
  lesson_id uuid not null references lessons(id),
  moment_id text not null,
  attempts  integer not null default 0,
  correct   boolean not null default false,
  done_at   timestamptz,
  primary key (user_id, lesson_id, moment_id)
);
