-- Migration: 0016_add_room_2205.sql
-- Description: Seed meeting room 2205 (capacity 120)
INSERT OR IGNORE INTO rooms (id, name, capacity_max, created_at) VALUES ('room2205', 'ห้องประชุม 2205', 120, 1730000000);
