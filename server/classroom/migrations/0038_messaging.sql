-- C-8 messaging & safety (PLAN-C8, school model). Bodies never leave the class
-- server; all time columns timestamptz (muse pattern rule).
create table if not exists threads (
  id text primary key,
  kind text not null check (kind in ('lesson_thread','ts_dm')),
  school_id text not null references schools(id),
  course_id text,
  lesson_id text,
  legal_hold boolean not null default false,
  locked boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists threads_school on threads(school_id);
create index if not exists threads_course on threads(course_id, lesson_id);

create table if not exists thread_members (
  thread_id text not null references threads(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('student','teacher')),
  muted boolean not null default false,
  primary key (thread_id, user_id)
);

create table if not exists messages (
  id text primary key,
  thread_id text not null references threads(id) on delete cascade,
  author_user_id uuid not null references users(id),
  body text not null,
  status text not null check (status in ('sent','held','held_quiet','rejected')),
  flags jsonb not null default '[]',
  deliver_after timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists messages_thread_created on messages(thread_id, created_at);

create table if not exists reports (
  id text primary key,
  message_id text not null references messages(id),
  by_user_id text not null,
  reason text not null,
  status text not null check (status in ('open','resolved','frozen')),
  created_at timestamptz not null default now()
);
create index if not exists reports_status on reports(status);

create table if not exists blocks (
  student_user_id uuid not null references users(id) on delete cascade,
  teacher_user_id uuid not null references users(id) on delete cascade,
  report_id text not null references reports(id),
  created_at timestamptz not null default now(),
  primary key (student_user_id, teacher_user_id)
);

create table if not exists dm_read_log (
  id text primary key,
  thread_id text not null references threads(id) on delete cascade,
  reader_user_id text not null,
  at timestamptz not null default now()
);
create index if not exists dm_read_log_thread on dm_read_log(thread_id);

create table if not exists mod_actions (
  id text primary key,
  message_id text not null,
  action text not null check (action in ('hold','release','reject','lock_thread','mute_user')),
  by_user_id text not null,
  at timestamptz not null default now()
);

-- PLAN-C8 §10: gate kind 'messaging' — S-1 CHECK was fixed on three kinds.
alter table parental_consents drop constraint if exists parental_consents_kind_check;
alter table parental_consents add constraint parental_consents_kind_check check (kind in ('base','ai_usage','data_sync','messaging'));
