-- Migration: 0023_rename_room2205_add_owl_activity.sql
-- Description: Rename room id room2205 -> hybridLearning (name: Hybrid Learning Room), move its bookings, and add OWL activity room (40 seats)
INSERT OR IGNORE INTO rooms (id, name, capacity_max, created_at)
  SELECT 'hybridLearning', 'ห้องประชุม Hybrid Learning Room', capacity_max, created_at FROM rooms WHERE id = 'room2205';
UPDATE bookings SET room_id = 'hybridLearning' WHERE room_id = 'room2205';
DELETE FROM rooms WHERE id = 'room2205';
INSERT OR IGNORE INTO rooms (id, name, capacity_max, created_at) VALUES ('owlActivity', 'ห้องกิจกรรม OWL ลานทางเชื่อม', 40, 1730000000);
