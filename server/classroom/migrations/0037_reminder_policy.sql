-- S-8 (muse #87): school-level reminder policy is a real persisted field,
-- set next to contract flags by the school's admin. jsonb, nullable (absent = no policy).
alter table schools add column if not exists reminder_policy jsonb;
