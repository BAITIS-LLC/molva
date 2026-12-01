-- UP-4: course freshness stamp + changelog (ADR-UP D6)
alter table courses add column if not exists freshness_stamp text;
alter table courses add column if not exists changelog jsonb not null default '[]';
