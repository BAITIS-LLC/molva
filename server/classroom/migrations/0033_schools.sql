-- S-1 school model (реш. 247 / ADR-S): tenant, roster students, parental consents
create table if not exists schools (
  id text primary key,
  name text not null,
  region text not null,
  contract_flags jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists class_groups (
  id text primary key,
  school_id text not null references schools(id) on delete cascade,
  name text not null,
  teacher_ids jsonb not null default '[]',
  course_ids jsonb not null default '[]'
);
create table if not exists school_students (
  user_id uuid primary key references users(id) on delete cascade,
  school_id text not null references schools(id) on delete cascade,
  class_id text not null default '',
  age_band int not null check (age_band between 12 and 17),
  first_login_code_hash text,
  first_login_expires_at timestamptz
);
create index if not exists school_students_code_hash on school_students(first_login_code_hash) where first_login_code_hash is not null;
create table if not exists parental_consents (
  id text primary key,
  student_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('base','ai_usage','data_sync')),
  file_uri text,
  granted_by_user_id text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists parental_consents_student on parental_consents(student_id, kind);
