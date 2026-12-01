alter table raids add column if not exists battle_mode text not null default 'fighting'
  check (battle_mode in ('jrpg', 'fighting', 'dungeon-crawler', 'card-battler'));
