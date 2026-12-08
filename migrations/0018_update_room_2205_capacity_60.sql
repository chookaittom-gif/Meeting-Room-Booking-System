-- Migration: 0018_update_room_2205_capacity_60.sql
-- Description: Update room2205 capacity_max from 40 to 60
UPDATE rooms SET capacity_max = 60 WHERE id = 'room2205';
