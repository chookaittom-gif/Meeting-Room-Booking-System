import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from '../lib/auth';
import { createBookingAtomic } from '../lib/booking-service';
import { lookupBookingStatus } from '../lib/status-lookup';
import { POST as loginPOST } from '../app/api/admin/login/route';
import { GET as meGET } from '../app/api/admin/me/route';
import { GET as listGET } from '../app/api/admin/bookings/route';
import { GET as exportGET } from '../app/api/admin/bookings/export/route';
import { POST as createPOST } from '../app/api/bookings/route';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 2);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const HASH = bcrypt.hashSync('Correct-pass-1', 4);

describe('Phase 20: session revocation and rate limits', () => {
  let db: D1Database;

  beforeEach(async () => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
    await db
      .prepare("INSERT INTO admins (id, username, password_hash, display_name, role, created_at) VALUES ('u1', 'tester', ?, 'ผู้ทดสอบ', 'admin', 1)")
      .bind(HASH)
      .run();
  });

  const login = (password: string, ip = '10.0.0.1') =>
    loginPOST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify({ username: 'tester', password }),
      })
    );
  const tokenFrom = async () => (await login('Correct-pass-1')).cookies.get('admin_session')!.value;
  const get = (handler: (req: NextRequest) => Promise<Response>, path: string, token: string) =>
    handler(new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: `admin_session=${token}` } }));
  const statuses = async (token: string) => [
    (await get(meGET, '/api/admin/me', token)).status,
    (await get(listGET, '/api/admin/bookings', token)).status,
    (await get(exportGET, '/api/admin/bookings/export', token)).status,
  ];

  it('20.1 a deleted account loses access at once', async () => {
    const token = await tokenFrom();
    expect(await statuses(token)).toEqual([200, 200, 200]);
    await db.prepare("DELETE FROM admins WHERE id = 'u1'").run();
    expect(await statuses(token)).toEqual([401, 401, 401]);
  });

  it('20.2 a role change applies to the existing session', async () => {
    const token = await tokenFrom();
    await db.prepare("UPDATE admins SET role = 'staff' WHERE id = 'u1'").run();
    expect(await statuses(token)).toEqual([200, 200, 403]);
  });

  it('20.3 a password reset ends existing sessions; the new login works', async () => {
    const token = await tokenFrom();
    await db.prepare("UPDATE admins SET password_hash = ? WHERE id = 'u1'").bind(bcrypt.hashSync('Another-pass-2', 4)).run();
    expect(await statuses(token)).toEqual([401, 401, 401]);
    const fresh = (await login('Another-pass-2')).cookies.get('admin_session')!.value;
    expect(await statuses(fresh)).toEqual([200, 200, 200]);
  });

  it('20.4 a signed token without the account fingerprint is refused', async () => {
    const old = await createSessionToken({ adminId: 'u1', username: 'tester', displayName: 'x', role: 'superadmin' });
    expect(await statuses(old)).toEqual([401, 401, 401]);
  });

  it('20.5 ten wrong passwords block that address for a while; successes do not count', async () => {
    for (let i = 0; i < 12; i++) expect((await login('Correct-pass-1')).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await login('nope-nope')).status).toBe(401);
    const blocked = await login('Correct-pass-1');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await login('Correct-pass-1', '10.0.0.2')).status).toBe(200);
  });

  it('20.6 one address can create 20 bookings an hour; rejected requests do not count', async () => {
    const post = (i: number, extra: Record<string, unknown> = {}) =>
      createPOST(
        new NextRequest('http://localhost:3000/api/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '10.0.0.9' },
          body: JSON.stringify({
            request_key: `rl-${i}`, room_id: i % 2 ? 'floor2' : 'floor7', activity_name: 'a', project_name: 'p',
            organization_name: 'o', accept_terms: true, coordinator_name: 'c', coordinator_phone: '0891234567',
            meeting_type: 'seminar', attendees_count: 20, staff_count: 0, table_layout: 'classroom', vvip_seats: 0, vip_seats: 0,
            starts_at: nine + Math.floor(i / 2) * 86400, ends_at: nine + Math.floor(i / 2) * 86400 + 3 * 3600, items: [], ...extra,
          }),
        })
      );
    for (let i = 0; i < 5; i++) expect((await post(100 + i, { attendees_count: 'abc' })).status).toBe(400);
    for (let i = 0; i < 20; i++) expect((await post(i)).status).toBe(200);
    expect((await post(0)).status).toBe(429);
    expect((await post(30)).status).toBe(429);
  });

  it('20.7 parallel guesses cannot pass the status-lookup limit', async () => {
    const { booking } = await createBookingAtomic(db, {
      request_key: 'lk', room_id: 'floor2', activity_name: 'a', project_name: 'p', coordinator_name: 'c',
      coordinator_phone: '0891234567', meeting_type: 'seminar', attendees_count: 20, staff_count: 0,
      table_layout: 'classroom', vvip_seats: 0, vip_seats: 0, starts_at: nine, ends_at: nine + 3 * 3600, items: [],
    });
    // Like real D1, reads take a round trip: without this the requests run one after another.
    const slow = (s: any): any => ({
      bind: (...args: unknown[]) => slow(s.bind(...args)),
      run: () => s.run(),
      all: () => s.all(),
      first: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return s.first();
      },
    });
    const remote = { ...(db as any), prepare: (q: string) => slow(db.prepare(q)) } as D1Database;
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        lookupBookingStatus(remote, { code: booking.booking_code, phone_last4: String(1000 + i) }, '10.0.0.7')
      )
    );
    expect(results.filter((r) => r.kind === 'not_found')).toHaveLength(10);
    expect(results.filter((r) => r.kind === 'rate_limited')).toHaveLength(30);
  });
});
