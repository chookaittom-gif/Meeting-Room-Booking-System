// Phase 22: fixes from the 2026-12-04 code review.
// 1) Catalog lookups must not resolve Object.prototype keys ('constructor', 'toString').
// 2) invoice / extra_details shapes are type-checked; only known extra fields are stored.
// 3) Meeting-type UPDATE is guarded by the old type, matching its history insert.
// 4) Booking-code collisions retry with a new code; 5) status route checks `reason` type;
// 6) malformed JSON / missing room_id return 400.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createSessionToken } from './session';
import { POST as bookingPOST } from '../app/api/bookings/route';
import { PATCH as statusPATCH } from '../app/api/bookings/[id]/status/route';
import { POST as lookupPOST } from '../app/api/bookings/status-lookup/route';
import { LOOKUP_MAX_FAILS_PER_CODE } from '../lib/status-lookup';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import {
  createBookingAtomic,
  calculateRoomFee,
  calculateTotalPrice,
  updateBookingMeetingType,
  generateBookingCode,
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
    useLegacyPending(db);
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

  it('22.6 retries with a new booking code when the random code is already taken', async () => {
    const zeros = (arr: any) => arr.fill(0); // every random byte 0 -> 'AAAA'
    const spy = vi.spyOn(crypto, 'getRandomValues');
    spy.mockImplementationOnce(zeros);
    const taken = generateBookingCode();
    expect(taken).toMatch(/-AAAA$/);
    await db
      .prepare(
        `INSERT INTO bookings (id, request_key, booking_code, room_id, activity_name, coordinator_name,
           coordinator_phone, meeting_type, attendees_count, table_layout, starts_at, ends_at, status, created_at, updated_at)
         VALUES ('old', 'old', ?, 'floor2', 'เก่า', 'c', '0800000000', 'seminar', 10, 'classroom', 1, 2, 'cancelled', 1, 1)`
      )
      .bind(taken)
      .run();

    spy.mockImplementationOnce(zeros); // the first attempt collides, the retry gets real randomness
    try {
      const single = await createBookingAtomic(db, payload());
      expect(single.booking.booking_code).not.toBe(taken);

      spy.mockImplementationOnce(zeros);
      const multi = await createBookingAtomic(db, payload({ days: 2, starts_at: nine + 48 * H, ends_at: nine + 51 * H }));
      expect(multi.booking.booking_code).not.toBe(taken);
      expect(multi.isExisting).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('22.7 status route rejects a non-string reason with 400', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    const token = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'แอดมิน', role: 'superadmin' });
    const res = await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${booking.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${token}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'rejected', reason: 123 }),
      }),
      { params: Promise.resolve({ id: booking.id }) }
    );
    expect(res.status).toBe(400);
  });

  it('22.8 booking route answers 400 for malformed JSON and a missing room_id', async () => {
    const post = (body: string) =>
      bookingPOST(new NextRequest('http://localhost:3000/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }));
    expect((await post('{bad')).status).toBe(400);
    const noRoom = { ...payload(), room_id: undefined, organization_name: 'หน่วยงาน', accept_terms: true };
    expect((await post(JSON.stringify(noRoom))).status).toBe(400);
  });

  it('22.9 special-diet counts are capped', async () => {
    const diet = (halal: number) => payload({ extra_details: { diet: { halal } } });
    await expect(createBookingAtomic(db, diet(999999999999))).rejects.toThrow(ValidationError);
    await expect(createBookingAtomic(db, diet(-1))).rejects.toThrow(ValidationError);
    await expect(createBookingAtomic(db, diet(20))).resolves.toBeTruthy();
  });

  it('22.10 a code locked by failed guesses tells the user how long to wait and who to contact', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    const lookup = (ip: string) =>
      lookupPOST(
        new NextRequest('http://localhost:3000/api/bookings/status-lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
          body: JSON.stringify({ code: booking.booking_code, phone_last4: '0000' }),
        })
      );
    for (let i = 0; i < LOOKUP_MAX_FAILS_PER_CODE; i++) await lookup(`198.51.100.${i}`);
    const res = await lookup('203.0.113.50');
    expect(res.status).toBe(429);
    const { error } = (await res.json()) as { error: string };
    expect(error).toMatch(/ลองใหม่ในอีก \d+ นาที/);
    expect(error).toContain('ติดต่อเจ้าหน้าที่');
  });
});
