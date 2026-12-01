-- DEBT S-5..S-8: persist RPG stores so a class-server restart loses nothing
-- (heroes already covered by 0036). timestamptz for every time column.
-- RPG lesson quests (S-6) — NOT the C-6 gamify `quests` table (name clash fixed)
create table if not exists lesson_quests (
  user_id text not null,
  lesson_id text not null,
  steps jsonb not null,
  done jsonb not null,
  xp integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create table if not exists unit_cards (
  user_id text not null,
  unit_id text not null,
  id text not null,
  course_id text not null,
  title text not null,
  rarity text not null,
  mastery double precision not null default 0,
  stability double precision not null default 1,
  last_reviewed_at timestamptz,
  art_svg text not null,
  dropped_from text not null,
  primary key (user_id, unit_id)
);
create table if not exists reminders (
  user_id text primary key,
  days jsonb not null,
  time_local text not null,
  tz_offset_min integer not null,
  enabled boolean not null default false,
  quiet_from text,
  quiet_to text
);
create table if not exists reminder_deliveries (
  user_id text not null,
  at timestamptz not null
);
create index if not exists reminder_deliveries_user_at on reminder_deliveries (user_id, at);
create table if not exists mechanics_runs (
  user_id text not null,
  lesson_id text not null,
  variant text not null,
  results jsonb not null,
  finished_at_sec double precision,
  primary key (user_id, lesson_id)
);
