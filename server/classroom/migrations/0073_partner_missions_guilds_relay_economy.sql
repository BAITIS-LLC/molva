-- 0073_partner_missions_guilds_relay_economy.sql
-- Package B: Partner Brief Missions with Entry Guardian-Boss, Multiclass Studio Room,
-- Seniority Knowledge Relay (5 stages), Guilds/Squads/Jams + Overnight AI Digest,
-- Micro-Freelance Escrow, Employer Talent Portal & Platform Impact Metrics (#/partner-missions)

CREATE TABLE IF NOT EXISTS partner_missions (
  id TEXT PRIMARY KEY,
  partner_name TEXT NOT NULL,
  partner_org_type TEXT NOT NULL DEFAULT 'startup',
  region_tag TEXT NOT NULL DEFAULT 'global',
  uncharted_zone_name TEXT NOT NULL,
  title TEXT NOT NULL,
  brief_summary TEXT NOT NULL,
  deliverable_spec TEXT NOT NULL,
  min_hero_level INTEGER NOT NULL DEFAULT 3,
  required_skill_nodes_json TEXT NOT NULL DEFAULT '[]',
  recommended_classes_json TEXT NOT NULL DEFAULT '[]',
  reputation_stake INTEGER NOT NULL DEFAULT 15,
  duration_hours INTEGER NOT NULL DEFAULT 72,
  guardian_boss_json TEXT NOT NULL DEFAULT '{}',
  rewards_json TEXT NOT NULL DEFAULT '{}',
  work_to_pay_months INTEGER NOT NULL DEFAULT 1,
  sponsor_pool_id TEXT,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_mission_attempts (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  squad_id TEXT,
  guardian_defeated INTEGER NOT NULL DEFAULT 0,
  guardian_score INTEGER NOT NULL DEFAULT 0,
  hints_disabled_enforced INTEGER NOT NULL DEFAULT 1,
  started_at BIGINT,
  deadline_at BIGINT,
  status TEXT NOT NULL DEFAULT 'locked',
  artifact_uri TEXT,
  process_notes TEXT,
  oral_defense_text TEXT,
  rewards_granted_json TEXT NOT NULL DEFAULT '[]',
  ed25519_badge_json TEXT,
  submitted_at BIGINT,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sponsor_scholarship_pools (
  id TEXT PRIMARY KEY,
  sponsor_name TEXT NOT NULL,
  sponsor_org TEXT NOT NULL,
  region_focus TEXT NOT NULL DEFAULT 'emerging_markets',
  total_seats INTEGER NOT NULL DEFAULT 1000,
  claimed_seats INTEGER NOT NULL DEFAULT 0,
  subscription_months_per_seat INTEGER NOT NULL DEFAULT 6,
  work_to_pay_enabled INTEGER NOT NULL DEFAULT 1,
  priority_talent_domains_json TEXT NOT NULL DEFAULT '[]',
  recipient_user_ids_json TEXT NOT NULL DEFAULT '[]',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS multiclass_profiles (
  user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT 'Герой Студии',
  primary_class TEXT NOT NULL DEFAULT 'code_mage',
  secondary_class TEXT,
  classes_xp_json TEXT NOT NULL DEFAULT '{}',
  hero_stats_json TEXT NOT NULL DEFAULT '{}',
  visual_evolution_rank INTEGER NOT NULL DEFAULT 1,
  visual_tier_title TEXT NOT NULL DEFAULT 'Rank 1 · Novice Initiate',
  visual_aura_style TEXT NOT NULL DEFAULT 'starter_ember',
  completed_real_projects_count INTEGER NOT NULL DEFAULT 0,
  reputation_score INTEGER NOT NULL DEFAULT 100,
  work_to_pay_months_earned INTEGER NOT NULL DEFAULT 0,
  studio_room_theme TEXT NOT NULL DEFAULT 'cyber_loft',
  studio_exhibits_json TEXT NOT NULL DEFAULT '[]',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_relays (
  id TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL,
  topic_title TEXT NOT NULL,
  course_id TEXT NOT NULL DEFAULT 'course-math-5',
  senior_user_id TEXT NOT NULL,
  senior_name TEXT NOT NULL,
  junior_user_id TEXT,
  junior_name TEXT,
  stage TEXT NOT NULL DEFAULT 'received',
  stage_order INTEGER NOT NULL DEFAULT 1,
  explanation_tip TEXT,
  mini_task_prompt TEXT,
  mini_task_expected_keywords_json TEXT NOT NULL DEFAULT '[]',
  junior_solution TEXT,
  senior_review_note TEXT,
  dual_bonus_awarded INTEGER NOT NULL DEFAULT 0,
  bonus_summary_json TEXT,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS peer_reviews (
  id TEXT PRIMARY KEY,
  reviewer_user_id TEXT NOT NULL,
  reviewer_name TEXT NOT NULL,
  author_user_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  project_title TEXT NOT NULL,
  rubric_scores_json TEXT NOT NULL DEFAULT '{}',
  feedback_text TEXT NOT NULL,
  helpfulness_score INTEGER NOT NULL DEFAULT 90,
  reputation_awarded INTEGER NOT NULL DEFAULT 25,
  mentor_xp_awarded INTEGER NOT NULL DEFAULT 40,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS regional_guilds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  language TEXT NOT NULL,
  category TEXT NOT NULL,
  safe_women_in_tech INTEGER NOT NULL DEFAULT 0,
  offline_hub_name TEXT,
  offline_hub_city TEXT,
  guild_level INTEGER NOT NULL DEFAULT 1,
  member_count INTEGER NOT NULL DEFAULT 1,
  mentors_json TEXT NOT NULL DEFAULT '[]',
  members_json TEXT NOT NULL DEFAULT '[]',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS cross_disciplinary_squads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mission_id TEXT,
  timezone_band TEXT NOT NULL DEFAULT 'Lagos_UTC+1',
  language TEXT NOT NULL DEFAULT 'en',
  target_level INTEGER NOT NULL DEFAULT 4,
  members_json TEXT NOT NULL DEFAULT '[]',
  contributions_json TEXT NOT NULL DEFAULT '[]',
  overnight_updates_json TEXT NOT NULL DEFAULT '[]',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS seasonal_jams (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  theme TEXT NOT NULL,
  region_scope TEXT NOT NULL DEFAULT 'Global · Lagos / Bangalore / Chengdu',
  duration_hours INTEGER NOT NULL DEFAULT 48,
  prize_pool_summary TEXT NOT NULL,
  partner_sponsor TEXT NOT NULL,
  participants_count INTEGER NOT NULL DEFAULT 0,
  submissions_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS freelance_escrow_orders (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  client_name TEXT NOT NULL,
  client_org TEXT NOT NULL,
  student_user_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  supervisor_mentor_id TEXT,
  budget_usd NUMERIC(10, 2) NOT NULL DEFAULT 120.00,
  platform_fee_pct INTEGER NOT NULL DEFAULT 10,
  platform_fee_usd NUMERIC(10, 2) NOT NULL DEFAULT 12.00,
  net_payout_usd NUMERIC(10, 2) NOT NULL DEFAULT 108.00,
  escrow_status TEXT NOT NULL DEFAULT 'created',
  deliverable_uri TEXT,
  delivery_notes TEXT,
  work_to_pay_applied INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS employer_hire_requests (
  id TEXT PRIMARY KEY,
  employer_name TEXT NOT NULL,
  employer_org TEXT NOT NULL,
  candidate_user_id TEXT NOT NULL,
  candidate_name TEXT NOT NULL,
  role_offered TEXT NOT NULL,
  offer_type TEXT NOT NULL DEFAULT 'internship_fast_track',
  message TEXT NOT NULL,
  verified_skills_matched_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'sent',
  created_at BIGINT NOT NULL
);
