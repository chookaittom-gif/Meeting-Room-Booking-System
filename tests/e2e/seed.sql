-- Local E2E-only seed for `wrangler d1` (local Miniflare D1, never applied to remote).
-- Runs before every `npm run test:e2e`:
--   1. clears leftover E2E bookings from previous runs (children first, then parents — FK order),
--   2. upserts the e2e-admin login account.
-- E2E booking rows are identified by the '%E2E%' marker in activity_name.

DELETE FROM line_notifications WHERE booking_id IN (SELECT id FROM bookings WHERE activity_name LIKE '%E2E%');
DELETE FROM notifications WHERE booking_id IN (SELECT id FROM bookings WHERE activity_name LIKE '%E2E%');
DELETE FROM booking_status_history WHERE booking_id IN (SELECT id FROM bookings WHERE activity_name LIKE '%E2E%');
DELETE FROM booking_items WHERE booking_id IN (SELECT id FROM bookings WHERE activity_name LIKE '%E2E%');
DELETE FROM bookings WHERE activity_name LIKE '%E2E%';

-- E2E admin: password E2eTest#2026 (bcrypt hash; pattern matches migrations/0001 seed style).
INSERT INTO admins (id, username, password_hash, display_name, role, created_at)
VALUES ('admin_e2e_local', 'e2e-admin', '$2a$10$MA/qubAaPcFKPQaMGDelquPPCBkUQdK9oU6q6F.CydGbjDDWzVqBa', 'E2E Test Admin', 'superadmin', 1730000000)
ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash, role = 'superadmin';
