-- IN-1 «Пути под программу»: boards offered by the school + the student's program.
alter table schools add column if not exists programs jsonb;
alter table school_students add column if not exists program text;
