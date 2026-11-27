import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import {
  createBookingAtomic,
  updateBookingStatus,
  updateBookingMeetingType,
  ValidationError,
} from '../lib/booking-service';
import { GET as calendarGET } from '../app/api/calendar/route';
import { CreateBookingPayload } from '../lib/types';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 5);
t.setUTCHours(2, 0, 0, 0); // 09:00 ICT
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;
const DAY = 86400;
const month = (epoch: number) => new Date((epoch + 7 * H) * 1000).toISOString().slice(0, 7);

const payload = (o: Record<string, unknown> = {}): CreateBookingPayload =>
  ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'อบรม',
    project_name: 'โครงการ',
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

/** A database whose statements matching `pattern` fail when executed. */
function failingOn(real: D1Database, pattern: RegExp): D1Database {
  const broken = {
    bind: () => broken,
    run: async () => {
      throw new Error('simulated D1 failure');
    },
    first: async () => {
      throw new Error('simulated D1 failure');
    },
    all: async () => {
      throw new Error('simulated D1 failure');
    },
  };
  return { ...(real as any), prepare: (q: string) => (pattern.test(q) ? broken : real.prepare(q)) } as D1Database;
}

describe('Phase 19: review fixes (calendar, multi-day setup, validation, atomic writes)', () => {
  let db: D1Database;
  const count = async (sql: string) => (await db.prepare(sql).first<{ n: number }>())!.n;
  const events = async (qs = '') =>
    ((await (await calendarGET(new NextRequest(`http://localhost:3000/api/calendar${qs}`))).json()) as any).events;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  it('19.1 calendar shows new bookings however many old ones exist', async () => {
    for (let i = 0; i < 250; i++) {
      const start = nine - (i + 40) * DAY;
      await db
        .prepare(
          `INSERT INTO bookings (id, request_key, booking_code, room_id, activity_name, project_name, coordinator_name,
             coordinator_phone, meeting_type, attendees_count, table_layout, starts_at, ends_at, status, created_at, updated_at)
           VALUES (?, ?, ?, 'floor2', 'เก่า', 'p', 'c', '0800000000', 'seminar', 10, 'classroom', ?, ?, 'cancelled', 1, 1)`
        )
        .bind(`o${i}`, `o${i}`, `O${i}`, start, start + H)
        .run();
    }
    const { booking } = await createBookingAtomic(db, payload());

    const inMonth = await events(`?month=${month(nine)}`);
    expect(inMonth.some((e: any) => e.id === booking.id)).toBe(true);
    expect(inMonth.every((e: any) => month(e.starts_at) === month(nine))).toBe(true);

    const oldMonth = month(nine - 100 * DAY);
    const past = await events(`?month=${oldMonth}`);
    expect(past.length).toBeGreaterThan(0);
    expect(past.every((e: any) => month(e.starts_at) === oldMonth)).toBe(true);

    expect((await events()).map((e: any) => e.id)).toEqual([booking.id]); // no month: today onwards
  });

  it('19.2 multi-day booking with setup on the previous day is accepted; setup applies to day 1 only', async () => {
    const setup = nine - DAY - H / 2; // 08:30 the day before
    const { booking } = await createBookingAtomic(db, payload({ days: 3, setup_starts_at: setup }));
    const rows = (await db.prepare('SELECT setup_starts_at AS s FROM bookings ORDER BY day_index').all<{ s: number | null }>()).results;
    expect(booking.setup_starts_at).toBe(setup);
    expect(rows.map((r) => r.s)).toEqual([setup, null, null]);
  });

  it('19.3 rejects wrong types, unreasonable quantities and oversized text with a ValidationError', async () => {
    const bad: Record<string, unknown>[] = [
      { attendees_count: 'abc' },
      { attendees_count: 10.5 },
      { staff_count: -1 },
      { staff_count: 'x' },
      { vip_seats: -2 },
      { starts_at: undefined },
      { ends_at: 'later' },
      { activity_name: 42 },
      { activity_name: 'x'.repeat(201) },
      { project_name: 'x'.repeat(201) },
      { coordinator_name: 'x'.repeat(201) },
      { coordinator_phone: 891234567 },
      { coordinator_line_id: 'x'.repeat(101) },
      { request_key: 'k'.repeat(101) },
      { equipment_needed: JSON.stringify({ items: [], other: '', notes: 'น'.repeat(1001) }) },
      { items: [{ item_code: 'buffet150', quantity: 0.5 }] },
      { items: [{ item_code: 'buffet150', quantity: 2001 }] },
      { items: [{ item_code: 'buffet150', quantity: '5' }] },
      { items: 'buffet150' },
    ];
    for (const o of bad) {
      await expect(createBookingAtomic(db, payload(o)), JSON.stringify(o).slice(0, 60)).rejects.toThrow(ValidationError);
    }
    expect(await count('SELECT COUNT(*) AS n FROM bookings')).toBe(0);
  });

  it('19.4 a failed write leaves no half-created booking', async () => {
    const items = [{ item_code: 'buffet150', quantity: 10 }];
    for (const days of [1, 3]) {
      await expect(
        createBookingAtomic(failingOn(db, /INSERT INTO booking_status_history/), payload({ days, items }))
      ).rejects.toThrow('simulated');
      expect(await count('SELECT COUNT(*) AS n FROM bookings')).toBe(0);
      expect(await count('SELECT COUNT(*) AS n FROM booking_items')).toBe(0);
    }
  });

  it('19.5 a failed status change keeps every day unchanged', async () => {
    const { booking } = await createBookingAtomic(db, payload({ days: 3 }));
    await expect(
      updateBookingStatus(failingOn(db, /INSERT INTO notifications/), booking.id, 'pending', 'approved', 'a1')
    ).rejects.toThrow('simulated');
    expect(await count("SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending'")).toBe(3);
    expect(await count("SELECT COUNT(*) AS n FROM booking_status_history WHERE to_status = 'approved'")).toBe(0);
  });

  it('19.6 a failed meeting-type change keeps the old type and fees', async () => {
    const { booking } = await createBookingAtomic(db, payload({ days: 2 }));
    await expect(
      updateBookingMeetingType(failingOn(db, /INSERT INTO booking_status_history/), booking.id, 'internal', 'a1')
    ).rejects.toThrow('simulated');
    expect(await count("SELECT COUNT(*) AS n FROM bookings WHERE meeting_type = 'seminar'")).toBe(2);
  });
});
