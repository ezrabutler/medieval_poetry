CREATE TABLE IF NOT EXISTS workspaces (
  poem_id TEXT PRIMARY KEY,
  translation TEXT NOT NULL,
  pairings TEXT NOT NULL,
  references_json TEXT NOT NULL,
  revision INTEGER NOT NULL
);
