-- Rollback for 0021 (only safe if no bookings reference the new rooms)
DELETE FROM rooms WHERE id IN ('aviation4', 'teak');
UPDATE rooms SET name = 'ห้องประชุมชั้น 2' WHERE id = 'floor2';
UPDATE rooms SET name = 'ห้องประชุมชั้น 7' WHERE id = 'floor7';
UPDATE rooms SET name = 'ห้องประชุม 2205' WHERE id = 'room2205';
