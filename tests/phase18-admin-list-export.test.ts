import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { createBookingAtomic } from '../lib/booking-service';
import { GET as listGET } from '../app/api/admin/bookings/route';
import { GET as exportGET } from '../app/api/admin/bookings/export/route';
import { CreateBookingPayload } from '../lib/types';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0); // 09:00 ICT tomorrow
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;
const DAY = 86400;
const ymd = (epoch: number) => new Date((epoch + 7 * H) * 1000).toISOString().slice(0, 10);

describe('Phase 18: admin booking list pagination, date filter and CSV export', () => {
  let db: D1Database;
  let queries: number;
  let admin: string;
  let staff: string;

  const token = (role: 'admin' | 'staff') =>
    createSessionToken({ adminId: `a_${role}`, username: role, displayName: role, role });

  const call = (handler: (req: NextRequest) => Promise<Response>, path: string, tok?: string) =>
    handler(new NextRequest(`http://localhost:3000${path}`, tok ? { headers: { cookie: `admin_session=${tok}` } } : undefined));

  const list = async (qs = '') => (await (await call(listGET, `/api/admin/bookings${qs}`, admin)).json()) as any;

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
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
  });

  // Direct inserts: bulk history without going through availability rules.
  const seed = async (n: number, status = 'approved') => {
    for (let i = 0; i < n; i++) {
      const id = `${status}-${i}`;
      const start = nine - (i + 10) * DAY;
      await db
        .prepare(
          `INSERT INTO bookings (id, request_key, booking_code, room_id, activity_name, coordinator_name,
             coordinator_phone, meeting_type, attendees_count, table_layout, starts_at, ends_at, status, created_at, updated_at)
           VALUES (?, ?, ?, 'floor2', 'เก่า', 'ผู้จอง', '0800000000', 'seminar', 10, 'classroom', ?, ?, ?, ?, ?)`
        )
        .bind(id, id, `CODE-${id}`, start, start + H, status, 1000 + i, 1000 + i)
        .run();
    }
  };

  beforeEach(async () => {
    const real = createMemoryD1Database();
    applyAllMigrations(real);
    useLegacyPending(real);
    db = real;
    queries = 0;
    setTestDatabase({
      ...(real as any),
      prepare: (q: string) => {
        queries++;
        return real.prepare(q);
      },
    });
    admin = await token('admin');
    staff = await token('staff');
    queries = 0;
  });

  it('18.1 reaches history past 300 rows, 10 per page, with a fixed query count', async () => {
    await seed(305);
    const first = await list();
    expect(first.total).toBe(305);
    expect(first.bookings).toHaveLength(10);
    const used = queries;
    expect(used).toBeLessThanOrEqual(6);

    queries = 0;
    const last = await list('?page=31');
    expect(last.page).toBe(31);
    expect(last.bookings).toHaveLength(5);
    expect(queries).toBe(used);
  });

  it('18.2 out-of-range page is clamped', async () => {
    await seed(12);
    expect((await list('?page=99')).page).toBe(2);
    expect((await list('?page=abc')).page).toBe(1);
  });

  it('18.3 status counts ignore the selected status but total follows it', async () => {
    await seed(3, 'approved');
    await seed(2, 'cancelled');
    const data = await list('?status=cancelled');
    expect(data.total).toBe(2);
    expect(data.counts).toEqual({ all: 5, pending: 0, approved: 3, rejected: 0, cancelled: 2 });
  });

  it('18.4 date range matches any day of a multi-day group', async () => {
    await createBookingAtomic(db, payload({ days: 3 }));
    const third = ymd(nine + 2 * DAY);
    expect((await list(`?from=${third}&to=${third}`)).total).toBe(1);
    expect((await list(`?from=${ymd(nine + 5 * DAY)}`)).total).toBe(0);
    expect((await list(`?to=${ymd(nine - DAY)}`)).total).toBe(0);
    expect((await list('?from=not-a-date')).total).toBe(1);
  });

  it('18.5 list keeps items, history and multi-day menu totals', async () => {
    await createBookingAtomic(db, payload({ days: 2, items: [{ item_code: 'buffet150', quantity: 60 }] }));
    queries = 0;
    const [b] = (await list()).bookings;
    expect(queries).toBeLessThanOrEqual(6);
    expect(b.items).toHaveLength(1);
    expect(b.history.length).toBeGreaterThanOrEqual(1);
    expect(b.day_menus).toHaveLength(2);
    expect(b.group_food_total_thb).toBe(150 * 60 * 2);
    expect(b.room_name).toBeTruthy();
  });

  it('18.6 export is admin-only', async () => {
    expect((await call(exportGET, '/api/admin/bookings/export')).status).toBe(401);
    expect((await call(exportGET, '/api/admin/bookings/export', staff)).status).toBe(403);
    expect((await call(exportGET, '/api/admin/bookings/export', admin)).status).toBe(200);
  });

  it('18.7 CSV has one row per booking, all pages, BOM, safe cells and few queries', async () => {
    await seed(305);
    await createBookingAtomic(
      db,
      payload({ days: 2, activity_name: '=HYPERLINK("x")', items: [{ item_code: 'buffet150', quantity: 60 }] })
    );
    queries = 0;
    const res = await call(exportGET, '/api/admin/bookings/export', admin);
    expect(queries).toBeLessThanOrEqual(4);
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain('attachment');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = new TextDecoder().decode(bytes).trimEnd().split('\r\n');
    expect(lines).toHaveLength(307); // header + 306 bookings
    const multi = lines.find((l) => l.includes('HYPERLINK'))!;
    expect(multi).toContain(`"'=HYPERLINK(""x"")"`);
    expect(multi).toContain('="0891234567"');
    expect(multi).toContain(`${ymd(nine)},${ymd(nine + DAY)},"09:00-12:00","",2,`);
    expect(multi).toContain(',18000,');
  });

  it('18.8 CSV follows the filters and omits email and invoice details', async () => {
    await seed(2, 'cancelled');
    await createBookingAtomic(db, payload({ coordinator_email: 'secret@example.com' }));
    const res = await call(exportGET, '/api/admin/bookings/export?status=pending', admin);
    const text = await res.text();
    expect(text.trimEnd().split('\r\n')).toHaveLength(2);
    expect(text).not.toContain('secret@example.com');
  });

  // Real D1 rejects LIKE patterns over 50 bytes (Thai is 3 bytes a letter); node:sqlite does not.
  it('18.9 long Thai search works under the D1 LIKE limit and matches wildcards literally', async () => {
    const name = 'การอบรมเชิงปฏิบัติการเพื่อพัฒนาบุคลากร';
    await createBookingAtomic(db, payload({ activity_name: name }));
    const real = db;
    setTestDatabase({
      ...(real as any),
      prepare: (q: string) => {
        const stmt = real.prepare(q);
        return {
          bind: (...values: unknown[]) => {
            if (/LIKE/i.test(q) && values.some((v) => typeof v === 'string' && Buffer.byteLength(v) > 50)) {
              throw new Error('LIKE or GLOB pattern too complex');
            }
            return stmt.bind(...values);
          },
        };
      },
    });
    const found = await list(`?search=${encodeURIComponent(name)}`);
    expect(found.total).toBe(1);
    expect(found.bookings[0].activity_name).toBe(name);
    const csv = await call(exportGET, `/api/admin/bookings/export?search=${encodeURIComponent(name)}`, admin);
    expect(csv.status).toBe(200);
    expect((await list(`?search=${encodeURIComponent('%')}`)).total).toBe(0);
    expect((await list('?search=bk-')).total).toBe(1); // booking code, any letter case
  });

  it('18.10 orders by date of use: upcoming nearest first, then past latest first', async () => {
    const now = Math.floor(Date.now() / 1000);
    // created_at falls with insert order, so sorting by submission date would not give this list
    const rows: [id: string, startDays: number, status: string, lead: string | null, days: number][] = [
      ['past-old', -6, 'approved', null, 1],
      ['past-new', -3, 'approved', null, 1],
      ['far', 30, 'approved', null, 1],
      ['cancelled', 7, 'cancelled', null, 1],
      ['near', 3, 'approved', null, 1],
      ['running', -1, 'approved', null, 2], // day 1 is over, day 2 is not
      ['running-d2', 1, 'approved', 'running', 2],
    ];
    for (const [i, [id, startDays, status, lead, days]] of rows.entries()) {
      const start = now + startDays * DAY;
      await db
        .prepare(
          `INSERT INTO bookings (id, request_key, booking_code, room_id, activity_name, coordinator_name,
             coordinator_phone, meeting_type, attendees_count, table_layout, starts_at, ends_at, status, created_at, updated_at,
             booking_group_id, day_index, days_total)
           VALUES (?, ?, ?, 'floor2', 'งาน', 'ผู้จอง', '0800000000', 'seminar', 10, 'classroom', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(id, id, `CODE-${id}`, start, start + H, status, 2000 - i, 2000 - i, lead ?? (days > 1 ? id : null), lead ? 2 : 1, days)
        .run();
    }
    const expected = ['running', 'near', 'cancelled', 'far', 'past-new', 'past-old'];
    expect((await list()).bookings.map((b: any) => b.id)).toEqual(expected);

    await seed(6); // older than every row above: they continue the past section onto page 2
    const ids = [...(await list()).bookings, ...(await list('?page=2')).bookings].map((b: any) => b.id);
    expect(ids).toEqual([...expected, ...[0, 1, 2, 3, 4, 5].map((i) => `approved-${i}`)]);
  });
});
