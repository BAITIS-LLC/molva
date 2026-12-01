-- BC-5: generated tests bound to units/locators (lesson/module/final)
create table if not exists unit_tests (
  id text primary key,
  book_id text not null,
  scope text not null check (scope in ('lesson','module','final')),
  scope_id text not null,
  title text not null,
  questions jsonb not null,
  pass_score integer not null
);
