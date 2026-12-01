-- Chat between an intern and the curators (adult internships only).
create table if not exists internship_messages (
  id text primary key,
  enrollment_id text not null,
  doc jsonb not null
);
create index if not exists internship_messages_enr on internship_messages (enrollment_id);
