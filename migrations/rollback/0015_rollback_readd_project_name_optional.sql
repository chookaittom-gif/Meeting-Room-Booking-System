-- Rollback: 0015_readd_project_name_optional.sql
-- Column was added as nullable (no data constraints), so dropping loses nothing
-- that wasn't already optional input.
ALTER TABLE bookings DROP COLUMN project_name;
