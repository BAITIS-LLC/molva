-- ADR-FAMILY: parent links and the per-child policy a parent can tighten.
create table if not exists guardian_links (
  id text primary key,
  school_id text not null,
  student_user_id text not null,
  parent_user_id text,
  invite_code_hash text,
  invite_expires_at timestamptz,
  status text not null,
  created_at timestamptz not null
);
create table if not exists child_policies (
  student_user_id text primary key,
  messaging text not null,
  ai_tutor boolean not null,
  avatars_social boolean not null,
  quiet_from text not null,
  quiet_to text not null,
  screen_minutes int,
  updated_at timestamptz not null
);
