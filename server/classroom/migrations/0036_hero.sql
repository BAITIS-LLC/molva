-- S-5 hero (muse #83: the hero must not vanish on class-server restart).
create table if not exists heroes (
  user_id text primary key,
  look jsonb not null,
  chars jsonb not null,
  unlocked_items jsonb not null default '[]',
  updated_at timestamptz not null
);
