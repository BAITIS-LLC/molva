-- S-2 class server (реш. 247 / ADR-S): pairing, devices, signed bundles, sync journal
create table if not exists pairing_codes (
  code_hash text primary key,
  by_user_id text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);
create table if not exists devices (
  id text primary key,
  name text not null,
  pubkey_fingerprint text not null,
  token_hash text not null unique,
  paired_at timestamptz not null,
  last_seen_at timestamptz not null
);
create table if not exists package_bundles (
  version text primary key,
  id text not null,
  package_uri text not null,
  manifest jsonb not null,
  key_id text not null,
  signature text not null,
  uploaded_by text not null,
  uploaded_at timestamptz not null
);
create table if not exists sync_events (
  id text primary key,
  student_id text not null,
  course_id text not null,
  lesson_id text not null,
  kind text not null,
  at timestamptz not null,
  device_id text not null
);
create index if not exists sync_events_course on sync_events(course_id);
