CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  team_name TEXT NOT NULL COLLATE NOCASE,
  diagnosis_points INTEGER NOT NULL CHECK (diagnosis_points BETWEEN 0 AND 90),
  action_points INTEGER NOT NULL CHECK (action_points BETWEEN 0 AND 90),
  safety_points INTEGER NOT NULL CHECK (safety_points BETWEEN 0 AND 60),
  reasoning_points INTEGER NOT NULL CHECK (reasoning_points BETWEEN 0 AND 60),
  total_score INTEGER NOT NULL CHECK (total_score BETWEEN 0 AND 300),
  submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (event_id, team_name)
);

CREATE INDEX IF NOT EXISTS submissions_leaderboard_idx
  ON submissions (event_id, total_score DESC, submitted_at ASC);
