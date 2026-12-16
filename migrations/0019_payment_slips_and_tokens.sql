-- Migration: 0019_payment_slips_and_tokens.sql
-- Description: Payment slip URL/metadata and verification fields (MariaDB-ready: stores Drive file_id & URL only, no binary).
-- Rollback: rollback/0019_rollback_payment_slips_and_tokens.sql

ALTER TABLE bookings ADD COLUMN payment_token TEXT;
ALTER TABLE bookings ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE bookings ADD COLUMN payment_slip_file_id TEXT;
ALTER TABLE bookings ADD COLUMN payment_slip_url TEXT;
ALTER TABLE bookings ADD COLUMN payment_slip_uploaded_at INTEGER;
ALTER TABLE bookings ADD COLUMN payment_note TEXT;
ALTER TABLE bookings ADD COLUMN payment_verified_at INTEGER;
ALTER TABLE bookings ADD COLUMN payment_verified_by TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_payment_token
  ON bookings(payment_token)
  WHERE payment_token IS NOT NULL;
