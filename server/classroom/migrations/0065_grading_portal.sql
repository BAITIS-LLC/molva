-- 0065_grading_portal.sql — Transparent Student Work Grading Portal (System No-Bot + AI/Dify Bot + Human Expert), Paper OCR & Digital Files, Sponsor Prizes & Top-100 Leaderboard

CREATE TABLE IF NOT EXISTS portal_submissions (
  id TEXT PRIMARY KEY,
  share_code TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  assignment_title TEXT NOT NULL,
  submission_type TEXT NOT NULL,
  file_name TEXT,
  file_mime TEXT,
  file_data_url TEXT,
  raw_text TEXT NOT NULL,
  ocr_confidence REAL,
  time_taken_sec INTEGER NOT NULL DEFAULT 120,
  system_score REAL NOT NULL,
  system_breakdown_json TEXT NOT NULL DEFAULT '{}',
  bot_score REAL NOT NULL,
  bot_breakdown_json TEXT NOT NULL DEFAULT '{}',
  human_score REAL,
  human_reviewer_name TEXT,
  human_feedback TEXT,
  final_quality_score REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_expert',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS portal_sponsor_prizes (
  id TEXT PRIMARY KEY,
  sponsor_name TEXT NOT NULL,
  sponsor_org TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT,
  rank_from INTEGER NOT NULL DEFAULT 1,
  rank_to INTEGER NOT NULL DEFAULT 3,
  min_quality_score REAL NOT NULL DEFAULT 80,
  min_answers_count INTEGER NOT NULL DEFAULT 1,
  max_avg_time_sec INTEGER NOT NULL DEFAULT 300,
  quantity INTEGER NOT NULL DEFAULT 3,
  claimed_count INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);
