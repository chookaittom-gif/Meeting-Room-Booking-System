-- Migration: 0012_add_terms_acceptance.sql
-- Description: Records when (and which version of) the terms / PDPA notice the booker accepted.
-- Nullable: rows created before this migration have no acceptance record.
-- Rollback: rollback/0012_rollback_terms_acceptance.sql

ALTER TABLE bookings ADD COLUMN terms_accepted_at INTEGER;
ALTER TABLE bookings ADD COLUMN terms_version TEXT;
