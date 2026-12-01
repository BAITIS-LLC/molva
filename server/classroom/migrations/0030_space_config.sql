alter table spaces add column if not exists config jsonb not null default '{}';
