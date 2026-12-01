-- OIDC hardening (claude #57): the account key is (provider, sub), never e-mail.
-- identities binds a provider subject to a user; oidc_nonces are server-issued,
-- one-time, 10-minute replay guards.
create table if not exists identities (
  provider text not null,
  sub text not null,
  user_id uuid not null references users(id),
  created_at text not null default now(),
  primary key (provider, sub)
);
create index if not exists identities_user_idx on identities(user_id);

create table if not exists oidc_nonces (
  nonce text primary key,
  provider text not null,
  expires_at text not null,
  used_at text
);
