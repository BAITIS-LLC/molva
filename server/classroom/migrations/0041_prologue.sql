-- IN-0 «Пролог героя» (очередь 9): prologue profiles + adaptive sessions.
-- Storage lives on the class server; payloads are JSONB; every time column is
-- timestamptz (standing rule).
create table if not exists prologue_profiles (
  user_id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists prologue_sessions (
  id text primary key,
  user_id text not null,
  payload jsonb not null,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists prologue_sessions_user on prologue_sessions (user_id, created_at);
