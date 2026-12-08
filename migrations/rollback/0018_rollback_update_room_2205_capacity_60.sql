-- Rollback: 0018_update_room_2205_capacity_60.sql
UPDATE rooms SET capacity_max = 40 WHERE id = 'room2205';
