-- C-2 · courses + enrollments (ADR-L2 D2).

create table courses (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references users(id),
  title text not null,
  description text not null default '',
  locale text not null default 'en',
  curriculum_tags jsonb not null default '{}',   -- {"board":"CBSE","exam":"JEE"}
  region_code text not null references regions(code),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table course_versions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id),
  version int not null,
  package_uri text not null,                     -- signed lesson package
  published_at timestamptz not null default now(),
  unique (course_id, version)
);

create table lessons (
  id uuid primary key default gen_random_uuid(),
  course_version_id uuid not null references course_versions(id),
  ordinal int not null,
  title text not null,
  duration_sec int not null,
  package_uri text not null,
  chapters jsonb not null default '[]',
  quiz jsonb not null default '{}',
  unique (course_version_id, ordinal)
);

create table enrollments (
  user_id uuid not null references users(id),
  course_id uuid not null references courses(id),
  region_code text not null references regions(code),
  enrolled_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active','completed','dropped')),
  primary key (user_id, course_id)
);

create index on courses (status, region_code);
create index on courses ((curriculum_tags::text));
