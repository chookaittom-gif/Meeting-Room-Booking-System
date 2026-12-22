-- Rollback for 0025. Export booking_audit first if its history must be kept.
DROP TRIGGER IF EXISTS trg_audit_history;
DROP TRIGGER IF EXISTS trg_audit_payment;
DROP TABLE IF EXISTS booking_audit;
ALTER TABLE bookings DROP COLUMN payment_method;
