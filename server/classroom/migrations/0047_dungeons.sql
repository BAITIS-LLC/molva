-- IN-8: coop dungeons — rooms, whitelist boss, per-member solves (no rankings).
create table if not exists dungeons (
  id text primary key,
  school_id text not null,
  class_id text not null,
  title text not null,
  boss jsonb not null,
  created_by_user_id text not null,
  created_at timestamptz not null default now()
);
create table if not exists dungeon_rooms (
  id text primary key,
  dungeon_id text not null references dungeons(id) on delete cascade,
  ordinal int not null,
  title text not null,
  prompt text not null,
  answer_mac text not null
);
create table if not exists dungeon_solves (
  dungeon_id text not null references dungeons(id) on delete cascade,
  room_id text not null,
  user_id text not null,
  at timestamptz not null default now(),
  primary key (dungeon_id, room_id, user_id)
);
create index if not exists dungeon_solves_d_idx on dungeon_solves(dungeon_id);
