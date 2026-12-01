-- Lesson metadata: summary, gate_task and acceptance criteria on lessons.
alter table lessons add column if not exists summary text;
alter table lessons add column if not exists gate_task text;
alter table lessons add column if not exists criteria jsonb not null default '[]'::jsonb;
