-- IN-12 «Здоровое использование»: school-configured soft daily use policy
-- (dailyLimitMin, breakAfterMin). Soft limits — never enforced as blocks.
alter table schools add column if not exists use_policy jsonb;
