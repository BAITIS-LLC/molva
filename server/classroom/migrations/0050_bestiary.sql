create table if not exists bestiary_cards (
  id text primary key,
  course_id text not null,
  creature_id text,
  name text not null,
  source text not null,
  mechanics text not null,
  attack text not null,
  level int not null,
  specialization text,
  kind text not null,
  image_note text,
  created_by_user_id text,
  created_at timestamptz not null
);
create table if not exists bestiary_bindings (
  id text primary key,
  card_id text not null references bestiary_cards(id) on delete cascade,
  target_type text not null,
  target_id text not null,
  created_at timestamptz not null
);
