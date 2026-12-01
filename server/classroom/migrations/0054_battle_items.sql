-- V-10/V-11: battle items earned by homework («подготовка к боссу»), spent in
-- the course boss raid. One grant per (user, source) — idempotent.
create table if not exists battle_items (
  id uuid primary key,
  user_id uuid not null references users(id),
  course_id uuid not null,
  kind text not null check (kind in ('potion','shield','insight')),
  source_id text not null,
  granted_at timestamptz not null default now(),
  used_at timestamptz,
  unique (user_id, source_id)
);
create index if not exists battle_items_user_course_idx on battle_items (user_id, course_id);
