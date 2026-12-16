-- Rollback: 0019_payment_slips_and_tokens.sql
DROP INDEX IF EXISTS idx_bookings_payment_token;
ALTER TABLE bookings DROP COLUMN payment_verified_by;
ALTER TABLE bookings DROP COLUMN payment_verified_at;
ALTER TABLE bookings DROP COLUMN payment_note;
ALTER TABLE bookings DROP COLUMN payment_slip_uploaded_at;
ALTER TABLE bookings DROP COLUMN payment_slip_url;
ALTER TABLE bookings DROP COLUMN payment_slip_file_id;
ALTER TABLE bookings DROP COLUMN payment_status;
ALTER TABLE bookings DROP COLUMN payment_token;
