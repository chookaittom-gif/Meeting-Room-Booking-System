-- Migration: 0021_add_rooms_aviation4_teak.sql
-- Description: Rename existing rooms, add Aviation (floor 4) and Teak boardroom-only rooms
INSERT OR IGNORE INTO rooms (id, name, capacity_max, created_at) VALUES ('aviation4', 'ห้องประชุมอาคารปฏิบัติการการบริการการบิน ชั้น 4', 40, 1730000000);
INSERT OR IGNORE INTO rooms (id, name, capacity_max, created_at) VALUES ('teak', 'ห้องประชุมไม้สัก อาคารศูนย์ปฏิบัติการเรียนรู้นอกห้องเรียนฯ', 30, 1730000000);
UPDATE rooms SET name = 'ห้องประชุมอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2' WHERE id = 'floor2';
UPDATE rooms SET name = 'ห้องประชุมอาคารประถมศึกษา ชั้น 7' WHERE id = 'floor7';
UPDATE rooms SET name = 'ห้องประชุม OWL: One World Library' WHERE id = 'room2205';
