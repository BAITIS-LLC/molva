-- Studio: works shared against a practice brief, and the critiques they receive.
-- One jsonb document per row, like internships and presenters.
create table if not exists studio_works (
  id text primary key,
  course_id text not null,
  user_id text not null,
  doc jsonb not null
);
create index if not exists idx_studio_works_course on studio_works (course_id);
-- Briefs a teacher wrote for a course.
create table if not exists studio_briefs (
  id text primary key,
  course_id text not null,
  doc jsonb not null
);
create index if not exists idx_studio_briefs_course on studio_briefs (course_id);
create table if not exists studio_critiques (
  id text primary key,
  work_id text not null,
  reviewer_id text not null,
  doc jsonb not null
);
create index if not exists idx_studio_critiques_work on studio_critiques (work_id);

-- Skill-map stars a learner has earned (they used to live in memory only and were lost on restart).
create table if not exists camp_star_boosts (
  key text primary key,
  doc jsonb not null
);

-- Workbench: a learner's own record on each "match the target" instrument.
create table if not exists workbench_records (
  key text primary key,
  doc jsonb not null
);

-- Pictures and clips a lesson script puts on screen (the files live in MEDIA_DIR / object storage).
create table if not exists lesson_assets (
  key text primary key,
  lesson_id text not null,
  doc jsonb not null
);
create index if not exists idx_lesson_assets_lesson on lesson_assets (lesson_id);

-- League: partner organisations, their opportunities, members' applications, the showcase.
create table if not exists league_docs (
  kind text not null,
  id text not null,
  doc jsonb not null,
  primary key (kind, id)
);

-- A league moderator checks partner organisations and showcase projects, and nothing else:
-- league staff do not need platform-admin powers.
alter table roles drop constraint if exists roles_kind_check;
alter table roles add constraint roles_kind_check
  check (kind in ('student','teacher','teacher_pending','parent','school_admin','platform_admin','sponsor','league_moderator'));
