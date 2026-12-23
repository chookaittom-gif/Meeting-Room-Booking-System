// Phase 25: fixes from the 2026-12-06 code review.
// 1) A failed LINE push is recorded as `failed` (the UPDATE bound 5 values to 4 placeholders).
// 2) A literal `null` JSON body returns 400, not 500 (status lookup, meeting type, Telegram toggle).
// 3) isRoomId ignores Object.prototype keys; 4) the Telegram pending message stays under 4096 chars.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createSessionToken } from './session';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic, updateBookingStatus } from '../lib/booking-service';
import { sendLineApprovedNotification } from '../lib/line-service';
import { pendingText } from '../lib/telegram-service';
import { isRoomId, CreateBookingPayload } from '../lib/types';
import { POST as lookupPOST } from '../app/api/bookings/status-lookup/route';
import { PATCH as meetingTypePATCH } from '../app/api/bookings/[id]/meeting-type/route';
import { PATCH as telegramPATCH, GET as telegramGET } from '../app/api/admin/telegram/route';
import { PATCH as userPATCH } from '../app/api/admin/users/[id]/route';
import { POST as resetPOST } from '../app/api/admin/users/[id]/reset-password/route';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 5);
t.setUTCHours(2, 0, 0, 0); // 09:00 ICT
const nine = Math.floor(t.getTime() / 1000);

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
    ends_at: nine + 3 * 3600,
    items: [],
    ...o,
  }) as CreateBookingPayload;

describe('Phase 25: review fixes', () => {
  let db: D1Database;
  const originalEnv = process.env;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
    setTestDatabase(db);
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('25.1 records a failed LINE push as failed with the LINE error', async () => {
    process.env.LINE_CHANNEL_ACCESS_TOKEN = 'test-mock-token-xyz';
    process.env.LINE_GROUP_ID = 'Cde89a0f1920dc6402fb558c99142326d';
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ message: 'quota exceeded' }), { status: 429 }));

    const { booking } = await createBookingAtomic(db, payload());
    await updateBookingStatus(db, booking.id, 'pending', 'approved', 'admin-1');
    const result = await sendLineApprovedNotification(db, booking.id);

    expect(result.success).toBe(false);
    const row = await db
      .prepare('SELECT status, attempts, error_message, payload_json FROM line_notifications WHERE booking_id = ?')
      .bind(booking.id)
      .first<{ status: string; attempts: number; error_message: string; payload_json: string | null }>();
    expect(row?.status).toBe('failed');
    expect(row?.attempts).toBe(1);
    expect(row?.error_message).toBeTruthy();
    expect(row?.error_message).not.toMatch(/bind|column index|parameter/i);
    expect(row?.payload_json).toBeTruthy();
  });

  it('25.2 a `null` JSON body returns 400, not 500', async () => {
    const lookup = await lookupPOST(
      new NextRequest('http://localhost:3000/api/bookings/status-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '10.0.0.1' },
        body: 'null',
      })
    );
    expect(lookup.status).toBe(400);

    const { booking } = await createBookingAtomic(db, payload());
    const token = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'แอดมิน', role: 'superadmin' });
    const headers = { 'Content-Type': 'application/json', cookie: `admin_session=${token}` };
    const mt = await meetingTypePATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${booking.id}/meeting-type`, { method: 'PATCH', headers, body: 'null' }),
      { params: Promise.resolve({ id: booking.id }) }
    );
    expect(mt.status).toBe(400);

    const tg = await telegramPATCH(
      new NextRequest('http://localhost:3000/api/admin/telegram', { method: 'PATCH', headers, body: '{bad' })
    );
    expect(tg.status).toBe(400);
  });

  it('25.3 isRoomId rejects Object.prototype keys', () => {
    expect(isRoomId('floor2')).toBe(true);
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(isRoomId(key)).toBe(false);
  });

  it('25.4 the Telegram pending message stays under 4096 chars with maximum free text', async () => {
    const long = 'ก'.repeat(1000);
    const { booking } = await createBookingAtomic(
      db,
      payload({
        activity_name: 'ก'.repeat(200),
        equipment_needed: JSON.stringify({ items: Array.from({ length: 20 }, () => 'ข'.repeat(80)), other: long, notes: long }),
      })
    );
    const text = pendingText({ ...booking, items: [] } as any);
    // Telegram counts the text after HTML parsing; strip tags and entities for the measure
    const visible = text.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, 'x');
    expect(visible.length).toBeLessThan(4096);
  });

  it('25.5 staff cannot read or toggle the Telegram settings', async () => {
    const token = await createSessionToken({ adminId: 's1', username: 'staff1', displayName: 'เจ้าหน้าที่', role: 'staff' });
    const headers = { 'Content-Type': 'application/json', cookie: `admin_session=${token}` };
    const url = 'http://localhost:3000/api/admin/telegram';
    expect((await telegramGET(new NextRequest(url, { headers }))).status).toBe(403);
    expect((await telegramPATCH(new NextRequest(url, { method: 'PATCH', headers, body: '{"enabled":false}' }))).status).toBe(403);
  });

  it('25.6 a superadmin can be renamed but not re-roled; names are capped at 100', async () => {
    const token = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'แอดมิน', role: 'superadmin' });
    const headers = { 'Content-Type': 'application/json', cookie: `admin_session=${token}` };
    const patch = (body: unknown) =>
      userPATCH(new NextRequest('http://localhost:3000/api/admin/users/a1', { method: 'PATCH', headers, body: JSON.stringify(body) }), {
        params: Promise.resolve({ id: 'a1' }),
      });
    expect((await patch({ display_name: 'ชื่อใหม่' })).status).toBe(200);
    expect((await patch({ display_name: 'ชื่อใหม่', role: 'admin' })).status).toBe(400);
    expect((await patch({ display_name: 'ก'.repeat(101) })).status).toBe(400);
    const row = await db.prepare('SELECT display_name, role FROM admins WHERE id = ?').bind('a1').first<{ display_name: string; role: string }>();
    expect(row).toEqual({ display_name: 'ชื่อใหม่', role: 'superadmin' });
  });

  it('25.7 a reset password longer than login accepts (200) is rejected', async () => {
    const token = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'แอดมิน', role: 'superadmin' });
    await createSessionToken({ adminId: 'u2', username: 'user2', displayName: 'ผู้ใช้', role: 'admin' });
    const res = await resetPOST(
      new NextRequest('http://localhost:3000/api/admin/users/u2/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${token}` },
        body: JSON.stringify({ new_password: 'a'.repeat(201) }),
      }),
      { params: Promise.resolve({ id: 'u2' }) }
    );
    expect(res.status).toBe(400);
  });
});
