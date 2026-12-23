import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { POST } from '../app/api/bookings/route';
import { PATCH } from '../app/api/bookings/[id]/meeting-type/route';
import { createBookingAtomic, updateBookingStatus, updateBookingMeetingType } from '../lib/booking-service';
import { TERMS_VERSION } from '../lib/terms';
import { CreateBookingPayload } from '../lib/types';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

describe('Phase 15: terms acceptance and admin meeting-type change', () => {
  let db: D1Database;
  let superToken: string;
  let adminToken: string;
  let staffToken: string;

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'สัมมนาเครือข่าย',
    coordinator_name: 'ผู้ประสานงาน',
    coordinator_phone: '0891234567',
    organization_name: 'หน่วยงานทดสอบ',
    coordinator_email: 'staff@dusit.ac.th',
    accept_terms: true,
    meeting_type: 'internal',
    attendees_count: 50,
    staff_count: 5,
    table_layout: 'theater',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [],
    ...o,
  });

  const post = (body: unknown) =>
    POST(new NextRequest('http://localhost/api/bookings', { method: 'POST', body: JSON.stringify(body) }));

  const patch = (id: string, body: unknown, token?: string) =>
    PATCH(
      new NextRequest(`http://localhost/api/bookings/${id}/meeting-type`, {
        method: 'PATCH',
        body: JSON.stringify(body),
        headers: token ? { cookie: `admin_session=${token}` } : {},
      }),
      { params: Promise.resolve({ id }) }
    );

  const row = (id: string) => db.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first<any>();

  beforeEach(async () => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
    setTestDatabase(db);
    superToken = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'ชูเกียรติ', role: 'superadmin' });
    adminToken = await createSessionToken({ adminId: 'a2', username: 'admin2', displayName: 'ผู้ดูแล', role: 'admin' });
    staffToken = await createSessionToken({ adminId: 'a3', username: 'staff3', displayName: 'เจ้าหน้าที่', role: 'staff' });
  });

  // ── Terms ──
  it('15.1 POST without accept_terms is rejected with 400 and nothing is stored', async () => {
    const res = await post(payload({ accept_terms: undefined }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).code).toBe('VALIDATION_ERROR');
    const c = await db.prepare('SELECT COUNT(*) AS c FROM bookings').first<{ c: number }>();
    expect(c!.c).toBe(0);
  });

  it('15.2 accept_terms must be exactly true (false / "true" / 1 are rejected)', async () => {
    for (const v of [false, 'true', 1]) {
      const res = await post({ ...payload(), accept_terms: v });
      expect(res.status).toBe(400);
    }
  });

  it('15.3 records server-side acceptance time and version; client-supplied values are ignored', async () => {
    const before = Math.floor(Date.now() / 1000);
    const res = await post({ ...payload(), terms_accepted_at: 1, terms_version: 'forged' });
    expect(res.status).toBe(200);
    const id = ((await res.json()) as any).booking.id;
    const b = await row(id);
    expect(b.terms_version).toBe(TERMS_VERSION);
    expect(b.terms_accepted_at).toBeGreaterThanOrEqual(before);
    expect(b.terms_accepted_at).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
  });

  it('15.4 bookings created without the route (legacy rows) keep NULL terms columns', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    const b = await row(booking.id);
    expect(b.terms_accepted_at).toBeNull();
    expect(b.terms_version).toBeNull();
  });

  it('15.5 multi-day booking stores acceptance on every day row', async () => {
    const res = await post({ ...payload({ meeting_type: 'seminar' }), days: 3 });
    expect(res.status).toBe(200);
    const { results } = await db.prepare('SELECT terms_accepted_at, terms_version FROM bookings').all<any>();
    expect(results).toHaveLength(3);
    expect(results.every((r: any) => r.terms_version === TERMS_VERSION && r.terms_accepted_at > 0)).toBe(true);
  });

  // ── Meeting type ──
  it('15.6 requires authentication (401) and rejects staff (403)', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    expect((await patch(booking.id, { meeting_type: 'seminar' })).status).toBe(401);
    expect((await patch(booking.id, { meeting_type: 'seminar' }, staffToken)).status).toBe(403);
    expect((await row(booking.id)).meeting_type).toBe('internal');
  });

  it('15.7 admin changes internal -> seminar: fee + deposit recomputed and history recorded', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    expect((await row(booking.id)).room_fee_thb).toBe(7500);

    const res = await patch(booking.id, { meeting_type: 'seminar' }, adminToken);
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data).toMatchObject({ success: true, from: 'internal', to: 'seminar', room_fee_thb: 7500, deposit_thb: 7500 });

    const b = await row(booking.id);
    expect(b).toMatchObject({ meeting_type: 'seminar', room_fee_thb: 7500, deposit_thb: 7500, status: 'pending' });

    const { results } = await db
      .prepare('SELECT * FROM booking_status_history WHERE booking_id = ? ORDER BY changed_at, rowid')
      .bind(booking.id)
      .all<any>();
    const last = results[results.length - 1];
    expect(last).toMatchObject({ from_status: 'pending', to_status: 'pending', changed_by: 'a2' });
    expect(last.reason).toContain('เปลี่ยนประเภทงาน');
  });

  it('15.8 superadmin can change too; wedding on floor7 uses that room\'s rate', async () => {
    const { booking } = await createBookingAtomic(db, payload({ room_id: 'floor7', attendees_count: 100, meeting_type: 'seminar' }));
    const res = await patch(booking.id, { meeting_type: 'wedding' }, superToken);
    expect(res.status).toBe(200);
    expect(await row(booking.id)).toMatchObject({ meeting_type: 'wedding', room_fee_thb: 17500, deposit_thb: 17500 });
  });

  it('15.9 multi-day: every day is updated, deposit stays on day 1 only, food totals untouched', async () => {
    const { booking } = await createBookingAtomic(
      db,
      payload({ days: 3, items: [{ item_code: 'lunch_set', quantity: 2 }] })
    );
    const foodBefore = (await row(booking.id)).total_price_thb;

    // Calling with a day-2 row id must still change the whole group.
    const day2 = await db.prepare('SELECT id FROM bookings WHERE day_index = 2').first<{ id: string }>();
    const res = await patch(day2!.id, { meeting_type: 'seminar' }, adminToken);
    expect(res.status).toBe(200);

    const { results } = await db
      .prepare('SELECT day_index, meeting_type, room_fee_thb, deposit_thb, total_price_thb FROM bookings ORDER BY day_index')
      .all<any>();
    expect(results.map((r: any) => r.meeting_type)).toEqual(['seminar', 'seminar', 'seminar']);
    expect(results.map((r: any) => r.room_fee_thb)).toEqual([7500, 7500, 7500]);
    expect(results.map((r: any) => r.deposit_thb)).toEqual([7500, 0, 0]);
    expect(results.every((r: any) => r.total_price_thb === foodBefore)).toBe(true);
  });

  it('15.10 non-pending bookings are rejected with 409 and left unchanged', async () => {
    for (const final of ['approved', 'cancelled', 'rejected'] as const) {
      const { booking } = await createBookingAtomic(db, payload({ starts_at: nine + 86400 * (final === 'approved' ? 2 : final === 'cancelled' ? 4 : 6), ends_at: nine + 86400 * (final === 'approved' ? 2 : final === 'cancelled' ? 4 : 6) + 3 * H }));
      await updateBookingStatus(db, booking.id, 'pending', final, 'a1', 'เหตุผล');
      const res = await patch(booking.id, { meeting_type: 'seminar' }, adminToken);
      expect(res.status).toBe(409);
      expect(await row(booking.id)).toMatchObject({ meeting_type: 'internal', room_fee_thb: 7500, deposit_thb: 7500 });
    }
  });

  it('15.11 validation: unknown type, same type, missing type, unknown booking', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    expect((await patch(booking.id, { meeting_type: 'party' }, adminToken)).status).toBe(400);
    expect((await patch(booking.id, { meeting_type: 'internal' }, adminToken)).status).toBe(400);
    expect((await patch(booking.id, {}, adminToken)).status).toBe(400);
    expect((await patch('does-not-exist', { meeting_type: 'seminar' }, adminToken)).status).toBe(404);
    expect(await row(booking.id)).toMatchObject({ meeting_type: 'internal', room_fee_thb: 7500 });
  });

  it('15.12 service: a concurrent approval wins — update refuses once status is no longer pending', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    await updateBookingStatus(db, booking.id, 'pending', 'approved', 'a1');
    await expect(updateBookingMeetingType(db, booking.id, 'seminar', 'a2')).rejects.toThrow();
    expect((await row(booking.id)).meeting_type).toBe('internal');
  });
});
