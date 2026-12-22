-- Migration: 0025_audit_and_payment_method.sql
-- Audit log that survives booking deletion (no FK), filled by triggers; plus the booker's payment method.
-- Rollback: rollback/0025_rollback_audit_and_payment_method.sql

ALTER TABLE bookings ADD COLUMN payment_method TEXT; -- 'transfer' | 'cash'; NULL = transfer (older rows)

CREATE TABLE IF NOT EXISTS booking_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id TEXT NOT NULL,
  booking_code TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor TEXT NOT NULL,
  detail TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_audit_at ON booking_audit(at);

INSERT INTO booking_audit (booking_id, booking_code, from_status, to_status, actor, detail, at)
SELECT h.booking_id, b.booking_code, h.from_status, h.to_status,
       COALESCE((SELECT display_name FROM admins WHERE id = h.changed_by), NULLIF(h.changed_by, 'booker'), 'ผู้จอง'),
       h.reason, h.changed_at
FROM booking_status_history h JOIN bookings b ON b.id = h.booking_id
ORDER BY h.changed_at, h.rowid;

CREATE TRIGGER IF NOT EXISTS trg_audit_history AFTER INSERT ON booking_status_history
BEGIN
  INSERT INTO booking_audit (booking_id, booking_code, from_status, to_status, actor, detail, at)
  SELECT NEW.booking_id, b.booking_code, NEW.from_status, NEW.to_status,
         COALESCE((SELECT display_name FROM admins WHERE id = NEW.changed_by), NULLIF(NEW.changed_by, 'booker'), 'ผู้จอง'),
         NEW.reason, NEW.changed_at
  FROM bookings b WHERE b.id = NEW.booking_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_payment AFTER UPDATE OF payment_status, payment_slip_uploaded_at ON bookings
WHEN NEW.payment_status IS NOT OLD.payment_status OR NEW.payment_slip_uploaded_at IS NOT OLD.payment_slip_uploaded_at
BEGIN
  INSERT INTO booking_audit (booking_id, booking_code, from_status, to_status, actor, detail, at)
  VALUES (NEW.id, NEW.booking_code, NEW.status, 'payment:' || NEW.payment_status,
          COALESCE((SELECT display_name FROM admins WHERE id = NEW.payment_verified_by AND NEW.payment_status != 'submitted'), 'ผู้จอง'),
          NEW.payment_note, NEW.updated_at);
END;
