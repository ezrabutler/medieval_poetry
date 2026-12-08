CREATE TABLE IF NOT EXISTS filter_preferences (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  min_lines INTEGER,
  max_lines INTEGER,
  authors_json TEXT NOT NULL
);
