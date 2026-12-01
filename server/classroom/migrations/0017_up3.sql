-- UP-3: review packs (ADR-UP D5)
create table if not exists review_packs (
  id text primary key,
  course_id uuid not null references courses(id) on delete cascade,
  period text not null,
  created_at bigint not null
);
create table if not exists review_items (
  id text primary key,
  pack_id text not null references review_packs(id) on delete cascade,
  signal_id uuid not null references signals(id) on delete cascade,
  targets jsonb not null default '[]',
  severity text not null check (severity in ('critical','important','optional')),
  patch jsonb not null,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','edited'))
);
create index if not exists review_items_pack on review_items (pack_id);
