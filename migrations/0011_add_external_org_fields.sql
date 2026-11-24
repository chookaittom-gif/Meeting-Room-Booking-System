-- Migration: 0011_add_external_org_fields.sql
-- Description: Organization / contact / invoice details, setup (rehearsal) start time, and
-- extra details JSON (special diets, snack serving times). All nullable: existing rows unaffected.
-- setup_starts_at: when set, the room is held from setup_starts_at (instead of starts_at) until ends_at.
-- Rollback: rollback/0011_rollback_external_org_fields.sql

ALTER TABLE bookings ADD COLUMN organization_name TEXT;
ALTER TABLE bookings ADD COLUMN coordinator_email TEXT;
ALTER TABLE bookings ADD COLUMN invoice_requested INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN invoice_name TEXT;
ALTER TABLE bookings ADD COLUMN invoice_address TEXT;
ALTER TABLE bookings ADD COLUMN invoice_tax_id TEXT;
ALTER TABLE bookings ADD COLUMN invoice_branch TEXT;
ALTER TABLE bookings ADD COLUMN setup_starts_at INTEGER;
ALTER TABLE bookings ADD COLUMN extra_details TEXT;
