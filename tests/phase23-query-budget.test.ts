// Phase 23: D1 Free allows 50 queries per request. A new multi-day booking with food, with LINE and
// Telegram both configured, must stay under that budget (each statement in a batch counted too).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { PUT as telegramPUT } from '../app/api/admin/telegram/route';
import { POST as bookingPOST } from '../app/api/bookings/route';
import { MAX_BOOKING_DAYS } from '../lib/types';

const D1_FREE_QUERY_LIMIT = 50;
const TOKEN = '123456789:' + 'A'.repeat(35);

/** Wraps a D1Database and counts executed statements (a batch counts every statement in it). */
function counting(real: D1Database) {
  const counter = { queries: 0, log: [] as string[] };
  const raw = new WeakMap<object, D1PreparedStatement>();
  const wrap = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const proxy = new Proxy(stmt as any, {
      get(target, prop) {
        if (prop === 'bind') return (...args: unknown[]) => wrap(target.bind(...args), sql);
        if (['first', 'run', 'all', 'raw'].includes(prop as string)) {
          return (...args: unknown[]) => {
            counter.queries++;
            counter.log.push(sql.trim().split(/\s+/).slice(0, 4).join(' '));
            return target[prop](...args);
          };
        }
        const v = target[prop];
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
    raw.set(proxy, stmt);
    return proxy;
  };
  const db = {
    ...(real as any),
    prepare: (sql: string) => wrap(real.prepare(sql), sql),
    batch: (stmts: D1PreparedStatement[]) => {
      counter.queries += stmts.length;
      counter.log.push(`batch x${stmts.length}`);
      return real.batch(stmts.map((s) => raw.get(s as object) ?? s));
    },
  } as D1Database;
  return { db, counter };
}

describe('Phase 23: D1 query budget per request', () => {
  let real: D1Database;

  beforeEach(async () => {
    real = createMemoryD1Database();
    applyAllMigrations(real);
    setTestDatabase(real);
    process.env.TELEGRAM_ENCRYPTION_KEY = 'unit-test-key';
    process.env.LINE_CHANNEL_ACCESS_TOKEN = 'test-line-token';
    process.env.LINE_GROUP_ID = 'C0000000000';
    vi.stubGlobal('fetch', vi.fn(async (url: any) => {
      const body = String(url).endsWith('/getMe') ? { ok: true, result: { username: 'bot' } } : { ok: true, result: {} };
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    const superToken = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'แอดมิน', role: 'superadmin' });
    const res = await telegramPUT(
      new NextRequest('http://localhost:3000/api/admin/telegram', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${superToken}` },
        body: JSON.stringify({ token: TOKEN, chat_id: '-1001234567890' }),
      })
    );
    expect(res.status).toBe(200);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.TELEGRAM_ENCRYPTION_KEY;
    delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
    delete process.env.LINE_GROUP_ID;
  });

  it(`23.1 a ${MAX_BOOKING_DAYS}-day booking with a different menu each day stays under ${D1_FREE_QUERY_LIMIT} queries`, async () => {
    const t = new Date();
    t.setUTCDate(t.getUTCDate() + 3);
    t.setUTCHours(2, 0, 0, 0); // 09:00 ICT
    const start = Math.floor(t.getTime() / 1000);
    const menu = [
      { item_code: 'tea1', quantity: 30 },
      { item_code: 'lunch_set', quantity: 30 },
      { item_code: 'juice', quantity: 30 },
      { item_code: 'water600', quantity: 30 },
    ];
    const { db, counter } = counting(real);
    setTestDatabase(db);

    const res = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
        body: JSON.stringify({
          request_key: crypto.randomUUID(), room_id: 'floor2', activity_name: 'อบรม', coordinator_name: 'สุดา',
          coordinator_phone: '0891234567', coordinator_email: 'suda@example.com', meeting_type: 'seminar', attendees_count: 30, staff_count: 0,
          table_layout: 'classroom', vvip_seats: 0, vip_seats: 0, starts_at: start, ends_at: start + 3 * 3600,
          days: MAX_BOOKING_DAYS, items: menu, items_by_day: Array.from({ length: MAX_BOOKING_DAYS }, () => menu),
          organization_name: 'หน่วยงาน', accept_terms: true,
        }),
      })
    );
    const json = (await res.json()) as any;
    expect(res.status, JSON.stringify(json)).toBe(200);
    expect(json.booking.days_total).toBe(MAX_BOOKING_DAYS);

    console.info(`D1 queries for a ${MAX_BOOKING_DAYS}-day booking: ${counter.queries}\n  ${counter.log.join('\n  ')}`);
    expect(counter.queries).toBeLessThanOrEqual(D1_FREE_QUERY_LIMIT);
  });
});
