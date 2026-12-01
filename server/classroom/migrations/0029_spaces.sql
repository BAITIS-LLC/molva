-- SP learning spaces (ADR-SP D7)
create table if not exists spaces (
  id text primary key,
  course_id text not null,
  lesson_id text,
  kind text not null,
  title text not null,
  created_by text not null,
  created_at timestamptz not null
);
create table if not exists space_sessions (
  id text primary key,
  space_id text not null,
  user_id text not null,
  state jsonb not null default '{}',
  updated_at timestamptz not null,
  unique (space_id, user_id)
);
