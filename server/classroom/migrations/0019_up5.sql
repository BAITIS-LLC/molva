-- UP-5: sweep cost accounting + per-course radar budget (ADR-UP D6)
alter table courses add column if not exists radar_budget_acu integer;
create table if not exists sweep_runs (
  id text primary key,
  course_id uuid not null references courses(id) on delete cascade,
  period text not null,
  checked int not null,
  emitted int not null,
  kept int not null,
  acu_cost int not null,
  at bigint not null
);
create index if not exists sweep_runs_course on sweep_runs (course_id, period);
