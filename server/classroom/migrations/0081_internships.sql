-- Company internships: templates, enrolments and submissions as documents (same pattern as mini-games).
create table if not exists internships (
  id text primary key,
  owner_user_id text not null,
  doc jsonb not null,
  updated_at bigint not null
);
create table if not exists internship_enrollments (
  id text primary key,
  internship_id text not null,
  user_id text not null,
  doc jsonb not null,
  unique (internship_id, user_id)
);
create index if not exists internship_enrollments_user on internship_enrollments (user_id);
create table if not exists internship_submissions (
  id text primary key,
  enrollment_id text not null,
  doc jsonb not null
);
create index if not exists internship_submissions_enr on internship_submissions (enrollment_id);
