-- IN-4: story-arc template attached to a course (whitelist id) + optional
-- author blurb (denylist-checked at write time). NULL = no arc.
alter table courses add column story_world text;
alter table courses add column story_blurb text;
