-- BC-3: book cards + per-user FSRS review state (ADR-BC D4)
create table if not exists book_cards (
  id text primary key,
  book_id text not null,
  unit_id text not null,
  kind text not null check (kind in ('recall','antimistake','example')),
  front text not null,
  back text not null,
  options jsonb,
  source jsonb
);

create table if not exists book_card_reviews (
  id text primary key,
  card_id text not null,
  user_id text not null,
  fsrs jsonb not null,
  unique (card_id, user_id)
);
