-- P-5: interest questionnaire + profiles.
create table if not exists interest_questions (
  id text primary key,
  tag text not null,
  prompt text not null,
  ordinal int not null default 0
);
create table if not exists interest_profiles (
  user_id uuid not null,
  program_id uuid not null references programs(id),
  tags jsonb not null default '{}'::jsonb,
  answered_at timestamptz not null default now(),
  primary key (user_id, program_id)
);
