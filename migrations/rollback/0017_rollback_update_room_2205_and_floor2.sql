-- Rollback: 0017_update_room_2205_and_floor2.sql
UPDATE rooms SET capacity_max = 120 WHERE id = 'room2205';
UPDATE rooms SET name = 'หอประชุมชั้น 2' WHERE id = 'floor2';
