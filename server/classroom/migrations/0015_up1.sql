-- UP-1: course radar — tracked objects + whitelisted sources (ADR-UP D1/D2)
create table if not exists tracked_objects (
  id uuid primary key,
  course_id uuid not null references courses(id) on delete cascade,
  kind text not null check (kind in ('tool','api','service','standard','law','price','topic')),
  name text not null,
  version text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (course_id, name)
);
create table if not exists tracked_object_sources (
  id uuid primary key default gen_random_uuid(),
  tracked_object_id uuid not null references tracked_objects(id) on delete cascade,
  kind text not null check (kind in ('release_notes','registry','vendor_blog','shutdown_notice','arxiv')),
  url text not null,
  cadence_days int not null default 30,
  trust text not null default 'secondary' check (trust in ('primary','secondary'))
);
