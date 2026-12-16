-- Rollback: 0020_rollback_hollow_square_layout.sql
-- Description: Revert bookings.table_layout CHECK constraint back to the 5 layouts (maps hollow_square -> ushape)
-- Safe PRAGMA-free rebuild preserving all FK-referencing child rows.

UPDATE bookings SET table_layout = 'ushape' WHERE table_layout = 'hollow_square';

CREATE TABLE _tmp_0020_booking_items AS SELECT * FROM booking_items;
CREATE TABLE _tmp_0020_booking_status_history AS SELECT * FROM booking_status_history;
CREATE TABLE _tmp_0020_notifications AS SELECT * FROM notifications;
CREATE TABLE _tmp_0020_line_notifications AS SELECT * FROM line_notifications;

DELETE FROM line_notifications;
DELETE FROM notifications;
DELETE FROM booking_status_history;
DELETE FROM booking_items;

CREATE TABLE IF NOT EXISTS bookings_old (
  id TEXT PRIMARY KEY,
  request_key TEXT NOT NULL UNIQUE,
  booking_code TEXT NOT NULL UNIQUE,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  activity_name TEXT NOT NULL,
  coordinator_name TEXT NOT NULL,
  coordinator_phone TEXT NOT NULL,
  coordinator_line_id TEXT,
  meeting_type TEXT NOT NULL CHECK(meeting_type IN ('seminar', 'small_group', 'wedding', 'internal')),
  attendees_count INTEGER NOT NULL CHECK(attendees_count > 0),
  staff_count INTEGER NOT NULL DEFAULT 0 CHECK(staff_count >= 0),
  table_layout TEXT NOT NULL CHECK(table_layout IN ('theater', 'classroom', 'cluster', 'ushape', 'boardroom')),
  vvip_seats INTEGER NOT NULL DEFAULT 0,
  vip_seats INTEGER NOT NULL DEFAULT 0,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'cancelled')),
  total_price_thb INTEGER NOT NULL DEFAULT 0,
  room_fee_thb INTEGER NOT NULL DEFAULT 0,
  deposit_thb INTEGER NOT NULL DEFAULT 0,
  equipment_needed TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  booking_group_id TEXT,
  day_index INTEGER NOT NULL DEFAULT 1,
  days_total INTEGER NOT NULL DEFAULT 1,
  organization_name TEXT,
  coordinator_email TEXT,
  invoice_requested INTEGER NOT NULL DEFAULT 0,
  invoice_name TEXT,
  invoice_address TEXT,
  invoice_tax_id TEXT,
  invoice_branch TEXT,
  setup_starts_at INTEGER,
  extra_details TEXT,
  terms_accepted_at INTEGER,
  terms_version TEXT,
  project_name TEXT,
  payment_token TEXT,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  payment_slip_file_id TEXT,
  payment_slip_url TEXT,
  payment_slip_uploaded_at INTEGER,
  payment_note TEXT,
  payment_verified_at INTEGER,
  payment_verified_by TEXT
);

INSERT INTO bookings_old (
  id, request_key, booking_code, room_id, activity_name,
  coordinator_name, coordinator_phone, coordinator_line_id,
  meeting_type, attendees_count, staff_count,
  table_layout, vvip_seats, vip_seats,
  starts_at, ends_at, status, total_price_thb, room_fee_thb, deposit_thb, equipment_needed,
  created_at, updated_at,
  booking_group_id, day_index, days_total,
  organization_name, coordinator_email,
  invoice_requested, invoice_name, invoice_address, invoice_tax_id, invoice_branch,
  setup_starts_at, extra_details, terms_accepted_at, terms_version, project_name,
  payment_token, payment_status, payment_slip_file_id, payment_slip_url,
  payment_slip_uploaded_at, payment_note, payment_verified_at, payment_verified_by
)
SELECT
  id, request_key, booking_code, room_id, activity_name,
  coordinator_name, coordinator_phone, coordinator_line_id,
  meeting_type, attendees_count, staff_count,
  table_layout, vvip_seats, vip_seats,
  starts_at, ends_at, status, total_price_thb, room_fee_thb, deposit_thb, equipment_needed,
  created_at, updated_at,
  booking_group_id, day_index, days_total,
  organization_name, coordinator_email,
  invoice_requested, invoice_name, invoice_address, invoice_tax_id, invoice_branch,
  setup_starts_at, extra_details, terms_accepted_at, terms_version, project_name,
  payment_token, payment_status, payment_slip_file_id, payment_slip_url,
  payment_slip_uploaded_at, payment_note, payment_verified_at, payment_verified_by
FROM bookings;

DROP TABLE bookings;

ALTER TABLE bookings_old RENAME TO bookings;

INSERT INTO booking_items SELECT * FROM _tmp_0020_booking_items;
INSERT INTO booking_status_history SELECT * FROM _tmp_0020_booking_status_history;
INSERT INTO notifications SELECT * FROM _tmp_0020_notifications;
INSERT INTO line_notifications SELECT * FROM _tmp_0020_line_notifications;

DROP TABLE _tmp_0020_line_notifications;
DROP TABLE _tmp_0020_notifications;
DROP TABLE _tmp_0020_booking_status_history;
DROP TABLE _tmp_0020_booking_items;

CREATE INDEX IF NOT EXISTS idx_bookings_room_time ON bookings(room_id, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_code ON bookings(booking_code);
CREATE INDEX IF NOT EXISTS idx_bookings_group ON bookings(booking_group_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_payment_token
  ON bookings(payment_token)
  WHERE payment_token IS NOT NULL;
