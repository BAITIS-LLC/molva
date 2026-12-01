-- Ordinary tables/indexes only: compatible with Replit Publish schema diff.
create table if not exists molva_runtime_state (
  id integer primary key check (id = 1),
  revision bigint not null default 0
);
create table if not exists molva_runtime_keys (
  purpose text primary key,
  encrypted_key text not null,
  created_at timestamptz not null default now()
);
create table if not exists molva_auth_rate_limits (
  key text primary key,
  window_start bigint not null,
  attempts integer not null
);
create unique index if not exists users_region_lower_email_uq on users (region_code, lower(email));
