-- IN-6: squad companion correspondence — lives on the class server, 90 days.
create table squad_messages (
  id uuid primary key,
  user_id uuid not null references users(id),
  direction text not null check (direction in ('in','out')),
  companion_id text,
  body text not null,
  flags jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index squad_messages_user_idx on squad_messages (user_id, created_at);
