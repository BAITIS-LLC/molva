-- C-1 · ADR-L2 D2 subset: regions/users/roles/consents/sessions/guardians.
-- Postgres 15+. region routing column is on every personal row.

create table regions (
  code text primary key,                    -- eu|us|asia|in|mena|ru
  name text not null,
  db_shard text not null                    -- physical shard this region maps to
);
-- every region the code knows (store.ts Region + REGION env values); users.region_code references it
insert into regions (code, name, db_shard) values
  ('eu','Europe','eu'), ('us','United States','us'), ('asia','Asia','asia'), ('in','India','in'),
  ('mena','Middle East & North Africa','mena'), ('ru','Russia','ru'), ('latam','Latin America','latam'), ('sea','South-East Asia','sea')
on conflict (code) do nothing;

create table users (
  id uuid primary key default gen_random_uuid(),
  region_code text not null references regions(code),
  email text not null,
  display_name text not null,
  birth_year int,
  birth_month int,                          -- null year ⇒ treated as minor (fail-closed)
  link_code text,                           -- minors only: parent presents this to link
  locale text not null default 'en',
  created_via text not null check (created_via in ('email','google','apple')),
  password_hash text,                       -- null for pure OIDC accounts
  status text not null check (status in ('active','pending_consent','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (region_code, email)
);

create table roles (
  user_id uuid not null references users(id),
  kind text not null check (kind in ('student','teacher','teacher_pending','parent','school_admin','platform_admin')),
  scope jsonb not null default '{}'
);
-- one role per (user, kind, scope): an expression can't be part of a PK, so a unique index
create unique index roles_user_kind_scope_uq on roles (user_id, kind, (scope::text));

create table guardians (
  child_user_id uuid not null references users(id),
  parent_user_id uuid not null references users(id),
  linked_at timestamptz not null default now(),
  primary key (child_user_id, parent_user_id)
);

create table consents (
  id uuid primary key default gen_random_uuid(),
  subject_user_id uuid not null references users(id),
  granted_by_user_id uuid not null references users(id),
  kind text not null check (kind in ('tos','parental','data_processing')),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  token_hash text not null unique,          -- sha256 of the opaque token
  region_code text not null references regions(code),
  last_seen_ip inet,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index on consents (subject_user_id) where revoked_at is null;
create index on sessions (user_id);
