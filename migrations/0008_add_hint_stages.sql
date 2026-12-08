ALTER TABLE game_runs
  ADD COLUMN hint_stage INTEGER NOT NULL DEFAULT 0
  CHECK (hint_stage BETWEEN 0 AND 2);

UPDATE game_runs
SET hint_stage = 1
WHERE hint_used = 1;
