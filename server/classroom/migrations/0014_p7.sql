-- P-7: course glossary (translation-consistent terms) — minors' "class-only"
-- portfolio is an access rule, no schema needed.
create table if not exists course_glossary (
  course_id uuid not null references courses(id) on delete cascade,
  term text not null,
  definition text not null,
  aliases jsonb not null default '[]',
  ordinal int not null,
  primary key (course_id, term)
);
