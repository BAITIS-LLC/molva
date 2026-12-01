-- BC-6: author layer notes (units/lessons/modules/assemblies)
create table if not exists author_notes (
  id text primary key,
  target_type text not null check (target_type in ('unit','lesson','module','assembly')),
  target_id text not null,
  text text not null,
  by_user_id text not null,
  at timestamptz not null
);
