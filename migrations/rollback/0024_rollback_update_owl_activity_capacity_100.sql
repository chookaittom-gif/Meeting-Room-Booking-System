-- Rollback: 0024_update_owl_activity_capacity_100.sql
UPDATE rooms SET capacity_max = 40 WHERE id = 'owlActivity';
