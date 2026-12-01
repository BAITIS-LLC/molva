-- Shared team-card reserve, owner-rescue windows and cosmetic team hero.
-- Existing HP/reward columns stay authoritative; extensible state lives together.
alter table raid_parties add column if not exists state jsonb not null default '{}'::jsonb;
