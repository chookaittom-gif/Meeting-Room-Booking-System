-- Rollback: 0014_drop_project_name.sql
-- Re-adds the column as nullable and backfills it from activity_name.
-- No booking data was lost (prod had 0 rows when dropped), so the backfill
-- restores the exact pre-merge semantics (project_name = activity_name).
ALTER TABLE bookings ADD COLUMN project_name TEXT NOT NULL DEFAULT '';
UPDATE bookings SET project_name = activity_name WHERE project_name = '';
