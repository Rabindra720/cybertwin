ALTER TABLE submissions
  ADD COLUMN elapsed_seconds INTEGER NOT NULL DEFAULT 0
  CHECK (elapsed_seconds >= 0);

ALTER TABLE submissions
  ADD COLUMN penalty_seconds INTEGER NOT NULL DEFAULT 0
  CHECK (penalty_seconds >= 0);

ALTER TABLE submissions
  ADD COLUMN final_time_seconds INTEGER NOT NULL DEFAULT 86400
  CHECK (final_time_seconds >= 0);

ALTER TABLE submissions
  ADD COLUMN wrong_answers INTEGER NOT NULL DEFAULT 0
  CHECK (wrong_answers >= 0);

CREATE TABLE IF NOT EXISTS game_runs (
  run_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  team_name TEXT NOT NULL COLLATE NOCASE,
  level_index INTEGER NOT NULL DEFAULT 0 CHECK (level_index BETWEEN 0 AND 3),
  task_index INTEGER NOT NULL DEFAULT 0 CHECK (task_index BETWEEN 0 AND 2),
  wrong_answers INTEGER NOT NULL DEFAULT 0 CHECK (wrong_answers >= 0),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (event_id, team_name)
);

CREATE INDEX IF NOT EXISTS game_runs_event_active_idx
  ON game_runs (event_id, completed_at);
