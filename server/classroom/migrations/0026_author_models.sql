-- BC-8: author's own LLM config for the book pipeline (one row per owner).
-- key_env holds the NAME of an env var, never key material.
create table if not exists author_models (
  owner_user_id text primary key,
  provider text not null,
  endpoint text not null,
  model text not null,
  key_env text not null,
  text_send_consent boolean not null default false,
  consented_at text,
  max_calls_per_run int not null default 24,
  max_chars_per_run int not null default 400000,
  updated_at text not null
);
