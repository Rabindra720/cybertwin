CREATE TABLE game_runs_new (
  run_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  team_name TEXT NOT NULL COLLATE NOCASE,
  level_index INTEGER NOT NULL DEFAULT 0 CHECK (level_index BETWEEN 0 AND 3),
  task_index INTEGER NOT NULL DEFAULT 0 CHECK (task_index BETWEEN 0 AND 3),
  wrong_answers INTEGER NOT NULL DEFAULT 0 CHECK (wrong_answers >= 0),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  sensor_wrong_answers INTEGER NOT NULL DEFAULT 0 CHECK (sensor_wrong_answers >= 0),
  access_wrong_answers INTEGER NOT NULL DEFAULT 0 CHECK (access_wrong_answers >= 0),
  update_wrong_answers INTEGER NOT NULL DEFAULT 0 CHECK (update_wrong_answers >= 0),
  hint_used INTEGER NOT NULL DEFAULT 0 CHECK (hint_used IN (0, 1)),
  sensor_hint_uses INTEGER NOT NULL DEFAULT 0 CHECK (sensor_hint_uses >= 0),
  access_hint_uses INTEGER NOT NULL DEFAULT 0 CHECK (access_hint_uses >= 0),
  update_hint_uses INTEGER NOT NULL DEFAULT 0 CHECK (update_hint_uses >= 0),
  UNIQUE (event_id, team_name)
);

INSERT INTO game_runs_new (
  run_id, event_id, team_name, level_index, task_index, wrong_answers,
  started_at, completed_at, sensor_wrong_answers, access_wrong_answers,
  update_wrong_answers, hint_used, sensor_hint_uses, access_hint_uses,
  update_hint_uses
)
SELECT
  run_id, event_id, team_name, level_index, task_index, wrong_answers,
  started_at, completed_at, sensor_wrong_answers, access_wrong_answers,
  update_wrong_answers, hint_used, sensor_hint_uses, access_hint_uses,
  update_hint_uses
FROM game_runs;

DROP TABLE game_runs;
ALTER TABLE game_runs_new RENAME TO game_runs;

CREATE INDEX game_runs_event_active_idx
  ON game_runs (event_id, completed_at);
