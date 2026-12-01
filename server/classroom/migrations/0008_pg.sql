-- PG milestone: post-review-fix columns the driver needs.
-- users: from the C-1 review fix (regional age gate + guardian link code).
alter table users
  add column if not exists birth_month int,
  add column if not exists link_code text;
alter table roles
  drop constraint if exists roles_kind_check;
alter table roles
  add constraint roles_kind_check check (kind in ('student','teacher','teacher_pending','parent','school_admin','platform_admin'));

-- lesson_packages: Ed25519 packages carry the signed manifest + key id
-- (manifest_sha256 kept for back-compat rows; new writes fill manifest too).
alter table lesson_packages
  add column if not exists manifest jsonb,
  add column if not exists key_id text;
