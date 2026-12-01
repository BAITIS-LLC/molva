-- Practice / internship reports (one per enrolment) with the curator's signature.
create table if not exists internship_reports (
  id text primary key,
  enrollment_id text not null unique,
  doc jsonb not null
);
