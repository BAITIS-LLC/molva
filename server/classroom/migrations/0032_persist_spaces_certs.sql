-- REV-77#3: restart data loss — spaces/sessions/certificates/AI calls were
-- mem-only. Persist them; also fix consents CHECK to allow 'ai_usage' (SP-4)
-- which INSERT would otherwise hit 23514.
alter table consents drop constraint if exists consents_kind_check;
alter table consents add constraint consents_kind_check check (kind in ('tos','data_processing','ai_usage'));

create table if not exists certificates (
  id text primary key,
  course_id text not null,
  user_id text not null,
  display_name text not null,
  course_title text not null,
  lessons_done integer not null default 0,
  issued_at timestamptz not null,
  signature text not null,
  key_id text not null,
  unique (course_id, user_id)
);

create table if not exists ai_calls (
  id text primary key,
  space_id text not null,
  course_id text not null,
  user_id text not null,
  acu integer not null default 1,
  at timestamptz not null default now()
  -- prompt/reply intentionally not persisted (prompts stay private to the session)
);
