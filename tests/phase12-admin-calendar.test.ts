import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from '../lib/auth';
import { createBookingAtomic } from '../lib/booking-service';
import { GET as adminGET } from '../app/api/admin/bookings/route';
import { GET as calendarGET } from '../app/api/calendar/route';
import { CreateBookingPayload } from '../lib/types';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

describe('Phase 12: admin list and public calendar with multi-day bookings', () => {
  let db: D1Database;
  let token: string;

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'อบรมหลายวัน',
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
  });

  beforeEach(async () => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
    token = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'ชูเกียรติ', role: 'superadmin' });
  });

  it('12.40 admin list shows one card per group, with days_total', async () => {
    await createBookingAtomic(db, payload({ days: 3 }));
    await createBookingAtomic(db, payload({ starts_at: nine + 10 * 86400, ends_at: nine + 10 * 86400 + 3 * H }));
    const res = await adminGET(new NextRequest('http://localhost:3000/api/admin/bookings', { headers: { cookie: `admin_session=${token}` } }));
    const data: any = await res.json();
    expect(data.bookings).toHaveLength(2);
    const group = data.bookings.find((b: any) => b.days_total === 3);
    expect(group.day_index).toBe(1);
    const single = data.bookings.find((b: any) => b.days_total === 1);
    expect(single).toBeTruthy();
  });

  it('12.41 public calendar lists every day with day_index and days_total', async () => {
    await createBookingAtomic(db, payload({ days: 3 }));
    const res = await calendarGET(new NextRequest('http://localhost:3000/api/calendar'));
    const data: any = await res.json();
    expect(data.events).toHaveLength(3);
    expect(data.events.map((e: any) => e.day_index)).toEqual([1, 2, 3]);
    expect(data.events.every((e: any) => e.days_total === 3)).toBe(true);
  });

  it('12.42 calendar still exposes no coordinator PII', async () => {
    await createBookingAtomic(db, payload({ days: 2 }));
    const res = await calendarGET(new NextRequest('http://localhost:3000/api/calendar'));
    const json = JSON.stringify(await res.json());
    expect(json).not.toContain('0891234567');
    expect(json).not.toContain('สุดา');
  });
});
