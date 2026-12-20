-- Migration: 0024_update_owl_activity_capacity_100.sql
-- Description: Update owlActivity capacity_max from 40 to 100
UPDATE rooms SET capacity_max = 100 WHERE id = 'owlActivity';
