-- Migration: 0013_add_status_lookup_attempts.sql
-- Description: Failed-attempt counters (fixed 15-minute windows) for the public booking status lookup
-- (POST /api/bookings/status-lookup). `key` is 'ip:<sha256 of client IP>' or 'code:<booking code>';
-- raw IP addresses are never stored.
-- Rollback: rollback/0013_rollback_status_lookup_attempts.sql

CREATE TABLE IF NOT EXISTS status_lookup_attempts (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_status_lookup_window ON status_lookup_attempts(window_start);
