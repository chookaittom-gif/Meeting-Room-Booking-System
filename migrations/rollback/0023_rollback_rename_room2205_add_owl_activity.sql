-- Rollback: 0023 (owlActivity is deleted only when it has no bookings)
INSERT OR IGNORE INTO rooms (id, name, capacity_max, created_at)
  SELECT 'room2205', 'ห้องประชุม OWL: One World Library', capacity_max, created_at FROM rooms WHERE id = 'hybridLearning';
UPDATE bookings SET room_id = 'room2205' WHERE room_id = 'hybridLearning';
DELETE FROM rooms WHERE id = 'hybridLearning';
DELETE FROM rooms WHERE id = 'owlActivity'
  AND NOT EXISTS (SELECT 1 FROM bookings WHERE room_id = 'owlActivity');
