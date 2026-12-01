-- S-4 AI tutor log (ADR-S D6: 90d retention, teacher sees flagged only)
create table if not exists tutor_log (
  id text primary key,
  student_id text not null,
  course_id text not null,
  question text not null,
  lang text not null check (lang in ('en','hi')),
  answer text,
  source text check (source in ('ai','teacher')),
  ai_marked boolean not null default false,
  flagged boolean not null default false,
  flagged_reason text,
  at timestamptz not null
);
create index if not exists tutor_log_flagged on tutor_log(flagged) where flagged;
create index if not exists tutor_log_at on tutor_log(at);
