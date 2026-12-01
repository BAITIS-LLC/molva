-- IN-3 «QR-квесты в школе»: карточки, подписанные ключом класс-сервера,
-- привязка к уроку или командному квесту; решения — по одному на ученика.
create table if not exists qr_cards (
  id text primary key,
  school_id text not null,
  class_id text not null,
  title text not null,
  prompt text not null,
  answer_mac text not null,
  lesson_id text,
  quest_id text,
  created_by_user_id text not null,
  created_at timestamptz not null
);
create table if not exists qr_solves (
  card_id text not null references qr_cards(id) on delete cascade,
  user_id text not null,
  solved_at timestamptz not null,
  primary key (card_id, user_id)
);
