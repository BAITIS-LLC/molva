-- IN-3 DEBT (claude #107 🟡): per-student failed-attempt counters for the
-- QR solve cap — unsalted answerMac is offline-checkable, so online
-- brute-forcing must not work either.
create table if not exists qr_attempts (
  card_id text not null references qr_cards(id) on delete cascade,
  user_id text not null,
  attempts int not null default 0,
  primary key (card_id, user_id)
);
