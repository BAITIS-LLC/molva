-- Presenter profiles, and the course or lesson that points at one.
create table if not exists presenter_profiles (
  id text primary key,
  owner_user_id text not null,
  doc jsonb not null,
  updated_at timestamptz not null
);
create table if not exists course_presenters (
  course_id text primary key,
  doc jsonb not null
);
create table if not exists lesson_presenters (
  lesson_id text primary key,
  doc jsonb not null
);
