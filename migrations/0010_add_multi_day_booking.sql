-- Migration: 0010_add_multi_day_booking.sql
-- Description: Multi-day consecutive booking. One row per day, linked by booking_group_id
-- (= id of the day-1 row). Existing rows keep NULL / 1 / 1 = single-day booking.
-- Rollback: rollback/0010_rollback_multi_day_booking.sql

ALTER TABLE bookings ADD COLUMN booking_group_id TEXT;
ALTER TABLE bookings ADD COLUMN day_index INTEGER NOT NULL DEFAULT 1;
ALTER TABLE bookings ADD COLUMN days_total INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_bookings_group ON bookings(booking_group_id);
