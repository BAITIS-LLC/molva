-- UP-2: radar signals (ADR-UP D3) — dedup key unique, evidence jsonb
create table if not exists signals (
  id uuid primary key,
  course_id uuid not null references courses(id) on delete cascade,
  object_id uuid not null references tracked_objects(id) on delete cascade,
  type text not null check (type in ('new_version','deprecation','shutdown','license_change','new_tool','trend')),
  summary text not null,
  evidence jsonb not null default '[]',
  confidence text not null check (confidence in ('low','medium','high')),
  dedup_key text not null unique,
  detected_at timestamptz not null default now()
);
create index if not exists signals_course on signals (course_id, detected_at desc);
