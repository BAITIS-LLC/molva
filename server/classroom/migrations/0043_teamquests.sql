-- IN-2 team quests of a class: teams partition the class roster; a quest is
-- credited by the team SUM (per-user counters exist for idempotent accounting
-- only — never exposed as rankings). All timestamps are timestamptz.
create table if not exists class_teams (
  id text primary key,
  school_id text not null,
  class_id text not null,
  name text not null,
  member_user_ids jsonb not null default '[]',
  created_at timestamptz
);
create table if not exists team_quests (
  id text primary key,
  school_id text not null,
  class_id text not null,
  title text not null,
  metric text not null,
  goal integer not null,
  created_by_user_id text,
  created_at timestamptz,
  done_at timestamptz
);
create table if not exists team_quest_contributions (
  quest_id text not null,
  user_id text not null,
  count integer not null,
  updated_at timestamptz,
  primary key (quest_id, user_id)
);
