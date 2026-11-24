-- Rollback: 0012_add_terms_acceptance.sql
-- WARNING: drops the terms acceptance records permanently. Back up D1 first.
ALTER TABLE bookings DROP COLUMN terms_accepted_at;
ALTER TABLE bookings DROP COLUMN terms_version;
