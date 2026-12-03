-- Migration: 0017_update_room_2205_and_floor2.sql
-- Description: Update room2205 capacity to 40 and rename floor2 to ห้องประชุมชั้น 2
UPDATE rooms SET capacity_max = 40 WHERE id = 'room2205';
UPDATE rooms SET name = 'ห้องประชุมชั้น 2' WHERE id = 'floor2';
