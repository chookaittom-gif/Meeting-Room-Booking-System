-- Rollback: 0011_add_external_org_fields.sql
-- WARNING: drops organization, email, invoice, setup time and extra details data permanently. Back up D1 first.
ALTER TABLE bookings DROP COLUMN organization_name;
ALTER TABLE bookings DROP COLUMN coordinator_email;
ALTER TABLE bookings DROP COLUMN invoice_requested;
ALTER TABLE bookings DROP COLUMN invoice_name;
ALTER TABLE bookings DROP COLUMN invoice_address;
ALTER TABLE bookings DROP COLUMN invoice_tax_id;
ALTER TABLE bookings DROP COLUMN invoice_branch;
ALTER TABLE bookings DROP COLUMN setup_starts_at;
ALTER TABLE bookings DROP COLUMN extra_details;
