alter table raids drop constraint if exists raids_battle_mode_check;
alter table raids add constraint raids_battle_mode_check
  check (battle_mode in ('jrpg', 'fighting', 'dungeon-crawler', 'card-battler', 'roguelike'));
