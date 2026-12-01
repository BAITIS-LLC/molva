-- V-10 «Битва с боссом курса»: self-paced co-op raid per class team.
-- Questions keep only a MAC of the correct option; state rows are upserted.
create table if not exists raids (
  id uuid primary key,
  school_id uuid not null,
  class_id uuid not null,
  course_id uuid not null,
  creature_id text not null,
  boss_name text not null,
  title text not null,
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  questions jsonb not null,
  created_by_user_id uuid not null references users(id),
  created_at timestamptz not null default now()
);
create index if not exists raids_class_idx on raids (class_id);
create table if not exists raid_parties (
  raid_id uuid not null references raids(id) on delete cascade,
  party_key text not null,          -- team id, or "solo:<userId>" with AI companions
  hp_max integer not null,
  hp integer not null,
  won_at timestamptz,
  rewarded jsonb not null default '[]',
  primary key (raid_id, party_key)
);
create table if not exists raid_members (
  raid_id uuid not null references raids(id) on delete cascade,
  user_id uuid not null references users(id),
  party_key text not null,
  state jsonb not null,             -- role, stamina, shield, open question, …
  primary key (raid_id, user_id)
);
create table if not exists raid_log (
  raid_id uuid not null references raids(id) on delete cascade,
  party_key text not null,
  at timestamptz not null,
  kind text not null,
  actor text,                       -- first name / companion name, never a user id
  target text,
  detail text
);
create index if not exists raid_log_party_idx on raid_log (raid_id, party_key, at);
