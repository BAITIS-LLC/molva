-- DEBT-4: persistent accessibility flag on users + payload on sync events.
alter table users add column if not exists accessibility boolean;
alter table sync_events add column if not exists data jsonb;
