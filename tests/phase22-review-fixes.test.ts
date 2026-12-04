// Phase 22: fixes from the 2026-12-04 code review.
// 1) Catalog lookups must not resolve Object.prototype keys ('constructor', 'toString').
// 2) invoice / extra_details shapes are type-checked; only known extra fields are stored.
// 3) Meeting-type UPDATE is guarded by the old type, matching its history insert.
import { describe, it, expect, beforeEach } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import {
  createBookingAtomic,
  calculateRoomFee,
  calculateTotalPrice,
  updateBookingMeetingType,
  ValidationError,
  StatusTransitionError,
} from '../lib/booking-service';
import { CreateBookingPayload } from '../lib/types';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 5);
t.setUTCHours(2, 0, 0, 0); // 09:00 ICT
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

const payload = (o: Record<string, unknown> = {}): CreateBookingPayload =>
  ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'อบรม',
    coordinator_name: 'สุดา',
    coordinator_phone: '0891234567',
    meeting_type: 'seminar',
    attendees_count: 60,
    staff_count: 0,
    table_layout: 'classroom',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [],
    ...o,
  }) as CreateBookingPayload;

describe('Phase 22: review fixes (catalog keys, payload shapes, meeting-type guard)', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  it('22.1 rejects prototype keys as food item codes', async () => {
    for (const code of ['constructor', 'toString', '__proto__']) {
      await expect(createBookingAtomic(db, payload({ items: [{ item_code: code, quantity: 1 }] }))).rejects.toThrow(ValidationError);
    }
    expect(calculateTotalPrice([{ item_code: 'constructor', quantity: 1 }]).total).toBe(0);
  });

  it('22.2 rejects unknown or prototype meeting types and room ids', async () => {
    for (const type of ['constructor', 'toString', 'party']) {
      await expect(createBookingAtomic(db, payload({ meeting_type: type }))).rejects.toThrow(ValidationError);
    }
    expect(() => calculateRoomFee('constructor', 'seminar')).toThrow(ValidationError);
    expect(() => calculateRoomFee('floor2', 'constructor' as any)).toThrow(ValidationError);
  });

  it('22.3 rejects non-string invoice fields with a ValidationError, not a TypeError', async () => {
    const bad = [
      { name: 123, address: 'ที่อยู่', tax_id: '0994000000000' },
      { name: 'หน่วยงาน', address: { x: 1 }, tax_id: '0994000000000' },
      { name: 'หน่วยงาน', address: 'ที่อยู่', tax_id: 994000000000 },
      { name: 'หน่วยงาน', address: 'ที่อยู่', tax_id: '0994000000000', branch: 5 },
      'not-an-object',
    ];
    for (const invoice of bad) {
      await expect(createBookingAtomic(db, payload({ invoice }))).rejects.toThrow(ValidationError);
    }
  });

  it('22.4 rejects malformed extra_details and stores only known fields', async () => {
    await expect(createBookingAtomic(db, payload({ extra_details: { diet: 'x' } }))).rejects.toThrow(ValidationError);
    await expect(createBookingAtomic(db, payload({ extra_details: { snack_times: { morning: 930 } } }))).rejects.toThrow(ValidationError);
    await expect(createBookingAtomic(db, payload({ extra_details: { diet: { allergy_note: ['a'] } } }))).rejects.toThrow(ValidationError);

    const { booking } = await createBookingAtomic(
      db,
      payload({ extra_details: { diet: { halal: 2, junk: 'x' }, snack_times: { morning: '10:00' }, junk: 'A'.repeat(10000) } })
    );
    expect(JSON.parse(booking.extra_details!)).toEqual({ diet: { halal: 2 }, snack_times: { morning: '10:00' } });
  });

  it('22.5 meeting-type change does not apply when the type already changed (no unlogged change)', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    // Simulate a racing admin: the type changes between our read and our write.
    const racing = {
      ...(db as any),
      batch: async (stmts: D1PreparedStatement[]) => {
        await db.prepare("UPDATE bookings SET meeting_type = 'internal' WHERE id = ?").bind(booking.id).run();
        return db.batch(stmts);
      },
    } as D1Database;
    await expect(updateBookingMeetingType(racing, booking.id, 'wedding', 'admin-1')).rejects.toThrow(StatusTransitionError);
    const row = await db.prepare('SELECT meeting_type FROM bookings WHERE id = ?').bind(booking.id).first<{ meeting_type: string }>();
    expect(row!.meeting_type).toBe('internal');
  });
});
