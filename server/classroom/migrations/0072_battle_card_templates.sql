-- Shared teacher-authored battle-card definitions and personal template links.
-- The legacy ten-level ceiling no longer applies to template-backed cards.
ALTER TABLE unit_cards
  DROP CONSTRAINT IF EXISTS unit_cards_activation_level_check;
ALTER TABLE unit_cards
  ADD COLUMN IF NOT EXISTS template_id TEXT,
  ADD CONSTRAINT unit_cards_activation_level_check CHECK (activation_level >= 1);

CREATE TABLE IF NOT EXISTS battle_card_templates (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('global', 'course')),
  course_id TEXT,
  title TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  definition_json TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_battle_card_templates_course
  ON battle_card_templates(scope, course_id, archived);
CREATE INDEX IF NOT EXISTS idx_unit_cards_template
  ON unit_cards(template_id);
