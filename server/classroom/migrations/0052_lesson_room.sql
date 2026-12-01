-- V-6 «Комната урока»: team chat under the player in quick phrases only
-- (no free text). Team-only, teacher sees the class, 90-day retention.
create table if not exists room_messages (
  id uuid primary key,
  class_id uuid not null,
  team_id uuid not null,
  lesson_id uuid not null,
  author_user_id uuid references users(id),
  companion_id text,
  phrase_id text not null,
  reported boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists room_messages_team_idx on room_messages (team_id, lesson_id, created_at);
create index if not exists room_messages_class_idx on room_messages (class_id, created_at);
