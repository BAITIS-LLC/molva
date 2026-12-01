-- BC-1: books + topic packages + chapters (ADR-BC D1/D7)
create table if not exists book_topics (
  id text primary key,
  owner_user_id uuid not null references users(id) on delete cascade,
  title text not null,
  created_at bigint not null
);
create table if not exists books (
  id text primary key,
  owner_user_id uuid not null references users(id) on delete cascade,
  topic_id text references book_topics(id) on delete set null,
  title text not null,
  author text not null default '',
  format text not null check (format in ('epub','pdf','docx','fb2','txt')),
  rights text not null check (rights in ('mine','licensed','public_domain','other')),
  status text not null default 'uploaded' check (status in ('uploaded','processing','ready','gated')),
  created_at bigint not null
);
create table if not exists book_chapters (
  id text primary key,
  book_id text not null references books(id) on delete cascade,
  ordinal int not null,
  title text not null,
  content text not null default '',
  locator text,
  unique (book_id, ordinal)
);
create index if not exists books_owner on books (owner_user_id);
