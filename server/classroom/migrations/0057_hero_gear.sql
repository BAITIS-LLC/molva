-- V-12 «Мой герой — снаряжение»: gear earned by study facts (one copy per item),
-- the worn loadout, the chosen title and the raid support counters.
create table if not exists hero_gear (
  user_id uuid not null references users(id),
  item_id text not null,
  reason_key text not null,
  source text not null,
  granted_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create table if not exists hero_loadout (
  user_id uuid primary key references users(id),
  slots jsonb not null,
  title text,
  supports jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
