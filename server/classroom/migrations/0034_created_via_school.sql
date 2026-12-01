-- #79: roster-created accounts use created_via='school' — widen the CHECK
alter table users drop constraint if exists users_created_via_check;
alter table users add constraint users_created_via_check check (created_via in ('email','google','apple','school'));
