-- Migration: 0015_readd_project_name_optional.sql
-- Description: Re-add project_name as an OPTIONAL column (2026-11-28 user request:
-- "ชื่อโครงการ (ถ้ามี) ไม่บังคับ"). Nullable, no backfill needed (0 bookings).
-- Unlike the original 0001 column this is NOT NOT NULL: omitted => NULL => hidden
-- in LINE/Telegram/admin/report/CSV everywhere.

ALTER TABLE bookings ADD COLUMN project_name TEXT;
