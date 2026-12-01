-- 0066_training_camp_constellation_duels.sql — Training Camp (#/training), Skill Mastery Constellation (#/constellation), Combat Stance Buffs & 1v1 / Squad Knowledge Duels

CREATE TABLE IF NOT EXISTS training_camp_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  mechanic_type TEXT NOT NULL,
  score_pct REAL NOT NULL,
  dps_rating INTEGER NOT NULL,
  avg_response_sec REAL NOT NULL,
  combo_max INTEGER NOT NULL DEFAULT 0,
  questions_answered INTEGER NOT NULL DEFAULT 0,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  buff_granted TEXT,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_combat_stances (
  student_id TEXT PRIMARY KEY,
  active_stance TEXT NOT NULL,
  bonus_pct INTEGER NOT NULL DEFAULT 15,
  sparring_streak INTEGER NOT NULL DEFAULT 1,
  pet_xp_earned INTEGER NOT NULL DEFAULT 0,
  expires_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_duels (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  topic_title TEXT NOT NULL,
  duel_type TEXT NOT NULL,
  challenger_id TEXT NOT NULL,
  challenger_name TEXT NOT NULL,
  challenger_squad TEXT,
  opponent_id TEXT NOT NULL,
  opponent_name TEXT NOT NULL,
  opponent_squad TEXT,
  questions_json TEXT NOT NULL DEFAULT '[]',
  challenger_score INTEGER NOT NULL DEFAULT 0,
  challenger_time_sec REAL NOT NULL DEFAULT 0,
  opponent_score INTEGER NOT NULL DEFAULT 0,
  opponent_time_sec REAL NOT NULL DEFAULT 0,
  winner_side TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  reward_tokens INTEGER NOT NULL DEFAULT 25,
  created_at BIGINT NOT NULL,
  completed_at BIGINT
);

INSERT INTO student_combat_stances (student_id, active_stance, bonus_pct, sparring_streak, pet_xp_earned, expires_at, updated_at)
VALUES
  ('default-student', 'berserk_strike', 15, 4, 140, 1893456000000, 1762250000000),
  ('st-top-1', 'chrono_sprint', 15, 7, 260, 1893456000000, 1762250000000)
ON CONFLICT (student_id) DO NOTHING;

INSERT INTO training_camp_sessions (id, student_id, course_id, mode, mechanic_type, score_pct, dps_rating, avg_response_sec, combo_max, questions_answered, xp_awarded, buff_granted, created_at)
VALUES
  ('tc-seed-1', 'default-student', 'math-7', 'dummy_drill', 'formula_blitz', 92, 418, 3.8, 6, 5, 35, 'berserk_strike', 1762246400000),
  ('tc-seed-2', 'default-student', 'math-7', 'boss_shadow', 'explorable', 88, 362, 4.3, 5, 3, 45, 'guardian_aegis', 1762248200000),
  ('tc-seed-3', 'default-student', 'math-7', 'top100_sprint', 'matching', 95, 485, 3.4, 7, 10, 50, 'chrono_sprint', 1762250000000)
ON CONFLICT (id) DO NOTHING;

INSERT INTO knowledge_duels (id, course_id, topic_title, duel_type, challenger_id, challenger_name, challenger_squad, opponent_id, opponent_name, opponent_squad, questions_json, challenger_score, challenger_time_sec, opponent_score, opponent_time_sec, winner_side, status, reward_tokens, created_at, completed_at)
VALUES
  ('duel-seed-1', 'math-7', 'Дроби и пропорции: Блиц-дуэль', '1v1', 'st-alisa', 'Алиса Морозова', 'Отряд Феникса', 'st-timur', 'Тимур Громов', 'Стражи Теорем', '[]', 5, 19.4, 4, 22.8, 'challenger', 'completed', 30, 1762241000000, 1762241600000),
  ('duel-seed-2', 'math-7', 'Битва Отрядов: Законы движения и формулы', 'squad_clash', 'st-phoenix-cap', 'Отряд Феникса', 'Отряд Феникса', 'st-theorem-cap', 'Стражи Теорем', 'Стражи Теорем', '[]', 4, 21.2, 5, 18.6, 'opponent', 'completed', 50, 1762243000000, 1762243800000),
  ('duel-seed-3', 'math-7', 'Спринт: Общий знаменатель и проценты', '1v1', 'st-daria', 'Дарья Соколова', 'Звёздный Авангард', 'open-challenger', 'Открытый вызов', 'Любой отряд', '[]', 4, 20.5, 0, 0, NULL, 'open', 35, 1762249000000, NULL),
  ('duel-seed-4', 'math-7', 'Штурм бастиона: Алгебраические тождества', 'squad_clash', 'st-vanguard-cap', 'Звёздный Авангард', 'Звёздный Авангард', 'open-squad', 'Ожидание отряда-соперника', 'Отряд Феникса', '[]', 4, 19.8, 0, 0, NULL, 'open', 60, 1762249500000, NULL)
ON CONFLICT (id) DO NOTHING;

