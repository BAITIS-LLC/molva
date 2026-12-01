-- P-4: submission artifacts — video/images/project link-or-archive metadata.
create table if not exists artifacts (
  id uuid primary key,
  user_id uuid not null,
  kind text not null check (kind in ('video','image','archive','link')),
  uri text not null,
  size_bytes bigint not null default 0,
  mime text,
  uploaded_at timestamptz not null default now()
);
create index if not exists artifacts_user on artifacts(user_id, uploaded_at);

alter table gates
  add column if not exists requires jsonb not null default '{}'::jsonb;
alter table gate_submissions
  add column if not exists artifact_ids jsonb not null default '[]'::jsonb;
