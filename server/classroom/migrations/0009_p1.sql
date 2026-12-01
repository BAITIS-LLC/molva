-- P-1 · program → level → stage/section → lesson (queue 3).
-- A "level" is a course referenced from a program with a catalog position
-- (a number label, not an enforced order) and prerequisite levels.

create table programs (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references users(id),
  title text not null,
  description text not null default '',
  locale text not null default 'en',
  region_code text not null references regions(code),
  created_at timestamptz not null default now()
);

create table program_levels (
  program_id uuid not null references programs(id),
  course_id uuid not null references courses(id),
  position int not null,                        -- catalog label, not order
  prerequisites jsonb not null default '[]',    -- courseIds of this program
  skill_tag text,
  primary key (program_id, course_id)
);

create table program_routes (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs(id),
  title text not null,                          -- e.g. "Game environments"
  level_course_ids jsonb not null default '[]', -- ordered recommended path
  accent text
);

-- stage/section grouping inside a level (e.g. stage 0..3)
create table course_sections (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id),
  ordinal int not null,
  title text not null,
  unique (course_id, ordinal)
);

alter table lessons add column section_id uuid;
