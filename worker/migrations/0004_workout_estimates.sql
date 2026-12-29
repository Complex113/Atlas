-- Atlas 1.14.0 - per-workout session time estimates
-- Cloudflare D1 SQLite schema migration (bound to Worker as `DB`).
-- One row per workout composition; the hash is the cache key the app and the Worker share.

CREATE TABLE IF NOT EXISTS workout_estimates (
  hash TEXT PRIMARY KEY,
  minutes INTEGER NOT NULL,
  reason TEXT,
  model TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_workout_estimates_created ON workout_estimates (created_at);
