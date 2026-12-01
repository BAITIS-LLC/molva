-- BC-4: course assemblies from book units (draft until BC-6 approval)
create table if not exists course_assemblies (
  id text primary key,
  book_id text not null,
  owner_user_id text not null,
  title text not null,
  modules jsonb not null,
  lessons jsonb not null,
  toc_similarity real not null default 0,
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null
);
