-- Lesson media kept videoKind only in memory, so a restart dropped file/youtube/vimeo.
alter table lesson_media add column if not exists video_kind text;
alter table lesson_media add column if not exists external_url text;
alter table lesson_media add column if not exists embed_url text;
alter table lesson_media add column if not exists vrm_avatar jsonb;
alter table lesson_media add column if not exists vrm_summary jsonb;
