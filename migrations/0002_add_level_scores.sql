ALTER TABLE submissions
  ADD COLUMN sensor_points INTEGER NOT NULL DEFAULT 0
  CHECK (sensor_points BETWEEN 0 AND 100);

ALTER TABLE submissions
  ADD COLUMN access_points INTEGER NOT NULL DEFAULT 0
  CHECK (access_points BETWEEN 0 AND 100);

ALTER TABLE submissions
  ADD COLUMN update_points INTEGER NOT NULL DEFAULT 0
  CHECK (update_points BETWEEN 0 AND 100);
