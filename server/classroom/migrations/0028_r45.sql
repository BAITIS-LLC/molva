-- R-4/R-5: course presenter preset + lesson-level curriculum tags
alter table courses add column if not exists presenter_preset text;
alter table lessons add column if not exists curriculum_tags jsonb;
