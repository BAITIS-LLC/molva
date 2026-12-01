CREATE TABLE IF NOT EXISTS knowledge_libraries (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  definition_json TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);
