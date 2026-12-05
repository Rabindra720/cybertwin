ALTER TABLE game_runs
  ADD COLUMN hint_used INTEGER NOT NULL DEFAULT 0
  CHECK (hint_used IN (0, 1));

ALTER TABLE game_runs
  ADD COLUMN sensor_hint_uses INTEGER NOT NULL DEFAULT 0
  CHECK (sensor_hint_uses >= 0);

ALTER TABLE game_runs
  ADD COLUMN access_hint_uses INTEGER NOT NULL DEFAULT 0
  CHECK (access_hint_uses >= 0);

ALTER TABLE game_runs
  ADD COLUMN update_hint_uses INTEGER NOT NULL DEFAULT 0
  CHECK (update_hint_uses >= 0);

CREATE TABLE submissions_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  team_name TEXT NOT NULL COLLATE NOCASE,
  diagnosis_points INTEGER NOT NULL CHECK (diagnosis_points BETWEEN 0 AND 90),
  action_points INTEGER NOT NULL CHECK (action_points BETWEEN 0 AND 90),
  safety_points INTEGER NOT NULL CHECK (safety_points BETWEEN 0 AND 60),
  reasoning_points INTEGER NOT NULL CHECK (reasoning_points BETWEEN 0 AND 60),
  total_score INTEGER NOT NULL CHECK (total_score BETWEEN 0 AND 350),
  submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  sensor_points INTEGER NOT NULL DEFAULT 0 CHECK (sensor_points BETWEEN 0 AND 100),
  access_points INTEGER NOT NULL DEFAULT 0 CHECK (access_points BETWEEN 0 AND 100),
  update_points INTEGER NOT NULL DEFAULT 0 CHECK (update_points BETWEEN 0 AND 150),
  elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  penalty_seconds INTEGER NOT NULL DEFAULT 0 CHECK (penalty_seconds >= 0),
  final_time_seconds INTEGER NOT NULL DEFAULT 86400 CHECK (final_time_seconds >= 0),
  wrong_answers INTEGER NOT NULL DEFAULT 0 CHECK (wrong_answers >= 0),
  hint_uses INTEGER NOT NULL DEFAULT 0 CHECK (hint_uses >= 0),
  UNIQUE (event_id, team_name)
);

INSERT INTO submissions_new (
  id, event_id, team_name, diagnosis_points, action_points, safety_points,
  reasoning_points, total_score, submitted_at, sensor_points, access_points,
  update_points, elapsed_seconds, penalty_seconds, final_time_seconds, wrong_answers
)
SELECT
  id, event_id, team_name, diagnosis_points, action_points, safety_points,
  reasoning_points, total_score, submitted_at, sensor_points, access_points,
  update_points, elapsed_seconds, penalty_seconds, final_time_seconds, wrong_answers
FROM submissions;

DROP TABLE submissions;
ALTER TABLE submissions_new RENAME TO submissions;

CREATE INDEX submissions_leaderboard_idx
  ON submissions (event_id, total_score DESC, submitted_at ASC);
