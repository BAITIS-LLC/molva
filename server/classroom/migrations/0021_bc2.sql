-- BC-2: learning units + gate reports + pipeline jobs (ADR-BC D3/D7)
create table if not exists learning_units (
  id text primary key,
  book_id text not null references books(id) on delete cascade,
  owner_user_id uuid not null references users(id) on delete cascade,
  title text not null,
  summary text not null default '',
  objective text not null default '',
  prerequisites jsonb not null default '[]',
  related jsonb not null default '[]',
  level int not null default 1 check (level between 1 and 6),
  est_minutes int not null default 3,
  mistakes jsonb not null default '[]',
  examples jsonb not null default '[]',
  sources jsonb not null default '[]',
  provenance text not null default 'ai-draft' check (provenance in ('ai-draft','author')),
  status text not null default 'draft' check (status in ('draft','approved')),
  created_at bigint not null
);
create index if not exists learning_units_book on learning_units (book_id);
create table if not exists gate_reports (
  id text primary key,
  book_id text not null references books(id) on delete cascade,
  chapter_id text not null references book_chapters(id) on delete cascade,
  verdict text not null check (verdict in ('pass','fail')),
  ngram_score real not null,
  per_unit jsonb not null default '[]',
  at bigint not null
);
create table if not exists pipeline_jobs (
  id text primary key,
  book_id text not null references books(id) on delete cascade,
  chapter_id text not null,
  stage text not null check (stage in ('reader','writer','gate')),
  model text not null,
  status text not null default 'ok' check (status in ('ok','failed')),
  cost_acu int not null default 0,
  at bigint not null
);
