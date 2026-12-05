-- Rollback: 0016_add_room_2205.sql
-- bookings.room_id references rooms(id): keep the room while any booking (even cancelled) uses it,
-- otherwise this fails with "FOREIGN KEY constraint failed". Remove those bookings first if needed.
DELETE FROM rooms WHERE id = 'room2205'
  AND NOT EXISTS (SELECT 1 FROM bookings WHERE room_id = 'room2205');
