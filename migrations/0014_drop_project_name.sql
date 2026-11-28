-- Migration: 0014_drop_project_name.sql
-- Description: Remove the redundant project_name column. The booking form merged
-- "ชื่อโครงการ/กิจกรรมหลัก" into "ชื่อกิจกรรม" (2026-11-28, commit ec9216c) and the
-- server derived project_name = activity_name since then. Production has 0 bookings,
-- so dropping the column loses no data. CSV/report now use activity_name only.

ALTER TABLE bookings DROP COLUMN project_name;
