-- Rollback: 0013_add_status_lookup_attempts.sql
-- Only drops rate-limit counters (no booking data). Safe.
DROP INDEX IF EXISTS idx_status_lookup_window;
DROP TABLE IF EXISTS status_lookup_attempts;
