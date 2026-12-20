import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic } from '../lib/booking-service';
import { NextRequest } from 'next/server';
import { GET as getAvailability } from '../app/api/availability/route';
import { CreateBookingPayload, ROOM_CATALOG, isRoomId, normalizeRoomId } from '../lib/types';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

const readSql = (...p: string[]) => fs.readFileSync(path.join(process.cwd(), ...p), 'utf8');

describe('Phase 32: Hybrid Learning Room rename and OWL activity room', () => {
  let db: D1Database;
  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'hybridLearning',
    activity_name: 'ประชุมคณะ',
    coordinator_name: 'ผู้ประสานงาน',
    coordinator_phone: '0891234567',
    coordinator_email: 'coord@example.com',
    organization_name: 'หน่วยงาน', accept_terms: true,
    meeting_type: 'seminar',
    attendees_count: 20,
    staff_count: 2,
    table_layout: 'boardroom',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [],
    ...o,
  });

  it('maps the legacy room2205 id to hybridLearning', () => {
    expect(normalizeRoomId('room2205')).toBe('hybridLearning');
    expect(normalizeRoomId('floor2')).toBe('floor2');
    expect(isRoomId('room2205')).toBe(false);
    expect(ROOM_CATALOG.hybridLearning.name).toBe('ห้องประชุม Hybrid Learning Room');
  });

  it('seeds renamed room and new OWL activity room in DB', async () => {
    const rows = await db.prepare("SELECT id, name, capacity_max FROM rooms WHERE id IN ('hybridLearning','owlActivity','room2205') ORDER BY id").all();
    expect(rows.results.map((r: any) => r.id)).toEqual(['hybridLearning', 'owlActivity']);
    expect((rows.results[1] as any).capacity_max).toBe(100);
  });

  it('moves existing bookings between ids on migrate and rollback', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    await db.exec(readSql('migrations', 'rollback', '0023_rollback_rename_room2205_add_owl_activity.sql'));
    let row = await db.prepare('SELECT room_id FROM bookings WHERE id = ?').bind(booking.id).first<{ room_id: string }>();
    expect(row?.room_id).toBe('room2205');
    await db.exec(readSql('migrations', '0023_rename_room2205_add_owl_activity.sql'));
    row = await db.prepare('SELECT room_id FROM bookings WHERE id = ?').bind(booking.id).first<{ room_id: string }>();
    expect(row?.room_id).toBe('hybridLearning');
  });

  it('accepts up to 100 attendees in owlActivity, rejects 101, and rolls back to 40', async () => {
    const { booking } = await createBookingAtomic(db, payload({ room_id: 'owlActivity', attendees_count: 100, table_layout: 'theater' }));
    expect(booking.room_id).toBe('owlActivity');
    await expect(
      createBookingAtomic(db, payload({ room_id: 'owlActivity', attendees_count: 101, table_layout: 'theater' }))
    ).rejects.toThrow('เกินความจุสูงสุดของห้อง (100 คน)');
    await db.exec(readSql('migrations', 'rollback', '0024_rollback_update_owl_activity_capacity_100.sql'));
    let row = await db.prepare("SELECT capacity_max FROM rooms WHERE id = 'owlActivity'").first<{ capacity_max: number }>();
    expect(row?.capacity_max).toBe(40);
    await db.exec(readSql('migrations', '0024_update_owl_activity_capacity_100.sql'));
    row = await db.prepare("SELECT capacity_max FROM rooms WHERE id = 'owlActivity'").first<{ capacity_max: number }>();
    expect(row?.capacity_max).toBe(100);
  });

  it('allows camelCase room IDs on /api/availability', async () => {
    for (const room of ['hybridLearning', 'owlActivity']) {
      const res = await getAvailability(new NextRequest(`http://localhost/api/availability?room=${room}&date=2026-12-25`));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toEqual({ success: true, busy: expect.any(Array) });
    }
  });
});
