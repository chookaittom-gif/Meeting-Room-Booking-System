-- Rollback: 0010_add_multi_day_booking.sql
-- WARNING: multi-day groups lose their link. Delete/merge group rows (day_index > 1) BEFORE running if any exist.
DROP INDEX IF EXISTS idx_bookings_group;
ALTER TABLE bookings DROP COLUMN booking_group_id;
ALTER TABLE bookings DROP COLUMN day_index;
ALTER TABLE bookings DROP COLUMN days_total;
