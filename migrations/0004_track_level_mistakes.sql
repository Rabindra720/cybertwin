ALTER TABLE game_runs
  ADD COLUMN sensor_wrong_answers INTEGER NOT NULL DEFAULT 0
  CHECK (sensor_wrong_answers >= 0);

ALTER TABLE game_runs
  ADD COLUMN access_wrong_answers INTEGER NOT NULL DEFAULT 0
  CHECK (access_wrong_answers >= 0);

ALTER TABLE game_runs
  ADD COLUMN update_wrong_answers INTEGER NOT NULL DEFAULT 0
  CHECK (update_wrong_answers >= 0);
