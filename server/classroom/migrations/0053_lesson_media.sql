-- V-9d «Видео урока»: rendered lesson video (avatar + teacher's voice), one per
-- lesson; the file lives in MEDIA_DIR, content-addressed by sha256.
create table if not exists lesson_media (
  lesson_id uuid primary key references lessons(id) on delete cascade,
  course_id uuid not null,
  file text not null,
  mime text not null check (mime in ('video/webm','video/mp4')),
  bytes bigint not null,
  sha256 text not null,
  uploaded_by uuid not null references users(id),
  uploaded_at timestamptz not null default now()
);
