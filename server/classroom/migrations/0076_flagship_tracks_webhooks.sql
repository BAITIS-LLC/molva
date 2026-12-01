-- 0076_flagship_tracks_webhooks.sql
-- Launch Package 2: 3 Flagship Day-1 Curriculum Tracks, Safe Sandboxed Code/SQL Runner (2.5s Watchdog),
-- Production Readiness Healthcheck, HMAC-Verified Payment Webhooks & Phone/WhatsApp OTP Auth

CREATE TABLE IF NOT EXISTS flagship_tracks (
  track_id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  primary_class TEXT NOT NULL,
  secondary_class TEXT,
  region_focus TEXT NOT NULL DEFAULT 'GLOBAL',
  lessons_json TEXT NOT NULL DEFAULT '[]',
  starter_cards_json TEXT NOT NULL DEFAULT '[]',
  partner_mission_ids_json TEXT NOT NULL DEFAULT '[]',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS flagship_track_enrollments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  primary_class TEXT NOT NULL,
  dropped_card_ids_json TEXT NOT NULL DEFAULT '[]',
  enrolled_at BIGINT NOT NULL,
  UNIQUE(user_id, track_id)
);

CREATE TABLE IF NOT EXISTS sandbox_safe_runs (
  run_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'default-student',
  language TEXT NOT NULL,
  code_text TEXT NOT NULL,
  status TEXT NOT NULL,
  timed_out INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  stdout_text TEXT NOT NULL DEFAULT '',
  result_json TEXT NOT NULL DEFAULT '{}',
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  signature_verified INTEGER NOT NULL DEFAULT 1,
  user_id TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  action_type TEXT NOT NULL DEFAULT 'subscription_activated',
  payload_json TEXT NOT NULL DEFAULT '{}',
  processed_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS phone_otp_challenges (
  challenge_id TEXT PRIMARY KEY,
  phone_number TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  otp_code_hash TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  verified_at BIGINT,
  user_id TEXT,
  created_at BIGINT NOT NULL
);

INSERT INTO flagship_tracks (
  track_id,
  course_id,
  title,
  subtitle,
  primary_class,
  secondary_class,
  region_focus,
  lessons_json,
  starter_cards_json,
  partner_mission_ids_json,
  updated_at
) VALUES
(
  'track-code-mage',
  'course-flagship-code-mage',
  'Код-Маг: Full-Stack Web, SQL & AI Инжиниринг',
  '6 уроков (70% практики): React State & Hooks, SQL Joins & Indexing, REST/Auth, Async Queues & Offline Sync, Prompt Audit, FinTech Micro-App',
  'code_mage',
  'producer',
  'IN_AF_LATAM',
  '["les-cm-1-react-state","les-cm-2-sql-joins","les-cm-3-rest-auth","les-cm-4-offline-queues","les-cm-5-prompt-audit","les-cm-6-fintech-capstone"]',
  '["unit-cm-react-hooks","unit-cm-sql-index","unit-cm-rest-hmac","unit-cm-offline-queue"]',
  '["mission-paystack-offline-pos","mission-bharat-upi-ledger"]',
  1762350000000
),
(
  'track-visual-architect',
  'course-flagship-visual-architect',
  'Визуал: UI/UX Дизайн, Композиция, 3D и Моушн',
  '6 уроков (70% практики): Visual Hierarchy & Grids, Color & Contrast WCAG, Mobile-First Emerging UI, 3D Silhouette & VRM Lighting, Motion Keyframes, Brand & App Kit',
  'visual_architect',
  'narrator',
  'IN_CN_SEA',
  '["les-va-1-hierarchy-grids","les-va-2-color-contrast","les-va-3-emerging-mobile-ui","les-va-4-3d-silhouette-vrm","les-va-5-motion-vfx","les-va-6-brand-kit-capstone"]',
  '["unit-va-grid-system","unit-va-wcag-contrast","unit-va-3d-silhouette","unit-va-motion-curve"]',
  '["mission-manila-vector-ui","mission-shenzhen-3d-shader"]',
  1762350000000
),
(
  'track-sound-narrator',
  'course-flagship-sound-narrator',
  'Звукарь и Нарратор: Саунд-дизайн, Афробитс/OST и Сторителлинг',
  '6 уроков (70% практики): Rhythm & Step-Sequencing, Frequency Balance & EQ, Interactive Game/Film SFX, Narrative Arc & Worldbuilding, Branching Dialogue, Indie Audio-Narrative Pack',
  'sound_alchemist',
  'narrator',
  'AF_LATAM_GLOBAL',
  '["les-sn-1-rhythm-sequencer","les-sn-2-eq-compression","les-sn-3-interactive-sfx","les-sn-4-narrative-arc","les-sn-5-branching-dialogue","les-sn-6-indie-pack-capstone"]',
  '["unit-sn-polyrhythm","unit-sn-eq-headroom","unit-sn-foley-sfx","unit-sn-branching-arc"]',
  '["mission-lagos-afrobeats-ost","mission-nairobi-interactive-folklore"]',
  1762350000000
)
ON CONFLICT (track_id) DO NOTHING;
