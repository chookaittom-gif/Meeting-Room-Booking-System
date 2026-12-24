import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { POST } from '../app/api/bookings/route';
import {
  createBookingAtomic,
  updateBookingStatus,
  deleteBooking,
  BookingConflictError,
  ValidationError,
} from '../lib/booking-service';
import { CreateBookingPayload } from '../lib/types';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;
const DAY = 86400;

describe('Phase 12: multi-day consecutive booking', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
    setTestDatabase(db);
  });

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'อบรมหลายวัน',
    coordinator_name: 'ผู้ประสานงาน',
    organization_name: 'หน่วยงานทดสอบ', accept_terms: true,
    coordinator_phone: '0891234567',
    coordinator_email: 'coord@example.com',
    meeting_type: 'seminar',
    attendees_count: 60,
    staff_count: 0,
    table_layout: 'classroom',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    days: 3,
    items: [{ item_code: 'lunch_set', quantity: 10 }],
    ...o,
  });

  const rows = async (where = '1=1') =>
    (await db.prepare(`SELECT * FROM bookings WHERE ${where} ORDER BY starts_at`).all<any>()).results ?? [];

  it('12.1 creates one row per day, linked by group id, same time window each day', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    const all = await rows();
    expect(all).toHaveLength(3);
    expect(all.map((r) => r.day_index)).toEqual([1, 2, 3]);
    expect(all.every((r) => r.days_total === 3)).toBe(true);
    expect(all.every((r) => r.booking_group_id === booking.id)).toBe(true);
    expect(all.map((r) => r.starts_at)).toEqual([nine, nine + DAY, nine + 2 * DAY]);
    expect(all.map((r) => r.ends_at - r.starts_at)).toEqual([3 * H, 3 * H, 3 * H]);
    // shared code prefix, unique per row
    expect(all[1].booking_code).toBe(`${all[0].booking_code}-D2`);
    expect(all[2].booking_code).toBe(`${all[0].booking_code}-D3`);
    // fee + deposit per day (sums to days x daily rate)
    expect(all.every((r) => r.room_fee_thb === all[0].room_fee_thb && r.room_fee_thb > 0)).toBe(true);
    // deposit is charged once: day 1 only
    expect(all[0].deposit_thb).toBeGreaterThan(0);
    expect(all.slice(1).every((r) => r.deposit_thb === 0)).toBe(true);
  });

  it('12.2 repeats food items and food total on every day (quantity is per day)', async () => {
    await createBookingAtomic(db, payload());
    const all = await rows();
    expect(all[0].total_price_thb).toBeGreaterThan(0);
    expect(all.every((r) => r.total_price_thb === all[0].total_price_thb)).toBe(true);
    for (const r of all) {
      const items = (await db.prepare('SELECT quantity FROM booking_items WHERE booking_id = ?').bind(r.id).all<any>()).results ?? [];
      expect(items).toHaveLength(1);
      expect(items[0].quantity).toBe(10);
    }
  });

  it('12.3 rejects the whole group when any day conflicts and inserts nothing', async () => {
    await createBookingAtomic(db, payload({ days: 1, starts_at: nine + DAY, ends_at: nine + DAY + 3 * H, items: [] }));
    await expect(createBookingAtomic(db, payload({ items: [] }))).rejects.toBeInstanceOf(BookingConflictError);
    const all = await rows();
    expect(all).toHaveLength(1); // only the pre-existing day-2 booking
  });

  it('12.4 conflict error lists the clashing day', async () => {
    await createBookingAtomic(db, payload({ days: 1, starts_at: nine + DAY, ends_at: nine + DAY + 3 * H, items: [] }));
    try {
      await createBookingAtomic(db, payload({ items: [] }));
      expect.unreachable();
    } catch (e: any) {
      expect(e.conflicts).toEqual([{ starts_at: nine + DAY, ends_at: nine + DAY + 3 * H, status: 'pending' }]);
    }
  });

  it('12.5 rejects days out of range (0, 31, non-integer)', async () => {
    for (const days of [0, 31, 1.5]) {
      await expect(createBookingAtomic(db, payload({ days, request_key: `k${days}` }))).rejects.toBeInstanceOf(ValidationError);
    }
    expect(await rows()).toHaveLength(0);
  });

  it('12.6 is idempotent on the same request_key', async () => {
    const p = payload();
    const a = await createBookingAtomic(db, p);
    const b = await createBookingAtomic(db, p);
    expect(b.isExisting).toBe(true);
    expect(b.booking.id).toBe(a.booking.id);
    expect(await rows()).toHaveLength(3);
  });

  it('12.7 a single-day booking keeps defaults (no group)', async () => {
    const { booking } = await createBookingAtomic(db, payload({ days: undefined, items: [] }));
    const r = (await rows())[0];
    expect(r.id).toBe(booking.id);
    expect(r.booking_group_id).toBeNull();
    expect(r.day_index).toBe(1);
    expect(r.days_total).toBe(1);
  });

  it('12.8 approving the lead approves every day; one history entry', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    await updateBookingStatus(db, booking.id, 'pending', 'approved', 'admin_chookait');
    expect((await rows()).map((r) => r.status)).toEqual(['approved', 'approved', 'approved']);
    const hist = (await db.prepare("SELECT * FROM booking_status_history WHERE to_status = 'approved'").all<any>()).results ?? [];
    expect(hist).toHaveLength(1);
  });

  it('12.9 acting on a non-lead day still changes the whole group', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    const day2 = (await rows())[1];
    await updateBookingStatus(db, day2.id, 'pending', 'cancelled', 'admin_chookait', 'ยกเลิก');
    expect((await rows()).map((r) => r.status)).toEqual(['cancelled', 'cancelled', 'cancelled']);
    expect(booking.id).not.toBe(day2.id);
  });

  it('12.10 cancelled days free the room for a new booking', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    await updateBookingStatus(db, booking.id, 'pending', 'cancelled', 'admin_chookait', 'ยกเลิก');
    const again = await createBookingAtomic(db, payload({ items: [] }));
    expect(again.isExisting).toBe(false);
  });

  it('12.11 deleting a cancelled group removes all days and dependent rows', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    await updateBookingStatus(db, booking.id, 'pending', 'cancelled', 'admin_chookait', 'ยกเลิก');
    await deleteBooking(db, booking.id);
    expect(await rows()).toHaveLength(0);
    for (const tbl of ['booking_items', 'booking_status_history', 'notifications']) {
      const n = (await db.prepare(`SELECT COUNT(*) AS c FROM ${tbl}`).first<any>())!.c;
      expect(n).toBe(0);
    }
  });

  it('12.12 allows weekend days (no weekday rule)', async () => {
    // find next Saturday 09:00 Bangkok within 30 days
    const d = new Date((nine + 7 * H) * 1000);
    while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() + 1);
    const sat = Math.floor(d.getTime() / 1000) - 7 * H;
    const { booking } = await createBookingAtomic(db, payload({ starts_at: sat, ends_at: sat + 3 * H, days: 2, items: [] }));
    expect(booking.days_total).toBe(2);
  });

  it('12.13 POST /api/bookings returns days_total and day_index', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload({ items: [] })),
      })
    );
    const data: any = await res.json();
    expect(res.status).toBe(200);
    expect(data.booking.days_total).toBe(3);
    expect(data.booking.day_index).toBe(1);
  });
});
