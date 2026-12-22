import { describe, it, expect, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { createSessionToken } from './session';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic } from '../lib/booking-service';
import { PUT as telegramPUT } from '../app/api/admin/telegram/route';
import { PATCH } from '../app/api/admin/bookings/[id]/payment/route';
import { CreateBookingPayload } from '../lib/types';

const start = Math.floor(Date.now() / 1000 / 86400 + 10) * 86400 + 2 * 3600;
const payload = (method: 'cash' | 'transfer'): CreateBookingPayload => ({
  request_key: crypto.randomUUID(), room_id: 'floor7', activity_name: 'ทดสอบ', coordinator_name: 'สมชาย',
  coordinator_phone: '0812345678', coordinator_email: 'a@example.com', meeting_type: 'seminar', attendees_count: 10,
  staff_count: 2, table_layout: 'classroom', vvip_seats: 0, vip_seats: 0, starts_at: start, ends_at: start + 3 * 3600,
  items: [], payment_method: method,
});

describe('Phase 37: notices when an admin confirms payment', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GAS_BRIDGE_URL;
    delete process.env.GAS_BRIDGE_SECRET;
    delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
    delete process.env.LINE_GROUP_ID;
    delete process.env.TELEGRAM_ENCRYPTION_KEY;
  });

  async function setup(method: 'cash' | 'transfer', deposit: number, status = 'approved') {
    const db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
    process.env.GAS_BRIDGE_URL = 'https://script.google.com/macros/s/test-bridge/exec';
    process.env.GAS_BRIDGE_SECRET = 'test-secret-123';
    process.env.LINE_CHANNEL_ACCESS_TOKEN = 'test-token';
    process.env.LINE_GROUP_ID = 'test-group';
    const { booking } = await createBookingAtomic(db, payload(method));
    await db.prepare('UPDATE bookings SET status = ?, room_fee_thb = 35000, deposit_thb = ? WHERE id = ?').bind(status, deposit, booking.id).run();
    const cookie = `admin_session=${await createSessionToken({ adminId: 'a37', username: 'boss37', displayName: 'Boss', role: 'superadmin' })}`;
    const sent: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      sent.push(String(init?.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const confirm = () => PATCH(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${booking.id}/payment`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ payment_status: 'verified' }),
      }),
      { params: Promise.resolve({ id: booking.id }) }
    );
    return { sent, confirm, cookie, db, id: booking.id };
  }

  it.each(['cash', 'transfer'] as const)('%s with deposit: email and LINE, only once', async (method) => {
    const { sent, confirm, db, id } = await setup(method, 20000);
    expect((await confirm()).status).toBe(200);
    const all = sent.join('\n');
    expect(sent.filter((b) => b.includes('send_email'))).toHaveLength(1);
    expect(all).toContain('ได้รับเงินมัดจำแล้ว การจองสมบูรณ์');
    expect(all).toContain('ได้รับมัดจำแล้ว');
    expect(all).toContain('ยอดคงเหลือ: 15,000 บาท');
    expect(all).not.toContain('รอรับเงินสด');
    const count = sent.length;
    await db.prepare("UPDATE bookings SET payment_note = 'ใบเสร็จ 1', payment_verified_at = 1 WHERE id = ?").bind(id).run();
    const again = await confirm();
    expect(await again.json()).toMatchObject({ payment_note: 'ใบเสร็จ 1', payment_verified_at: 1 });
    expect(sent).toHaveLength(count);
  });

  it('no deposit: says paid, no balance line', async () => {
    const { sent, confirm } = await setup('transfer', 0);
    await confirm();
    const all = sent.join('\n');
    expect(all).toContain('ได้รับชำระเงินแล้ว');
    expect(all).not.toContain('มัดจำ');
    expect(all).not.toContain('ยอดคงเหลือ');
  });

  it('a booking that is not approved sends nothing', async () => {
    const { sent, confirm } = await setup('transfer', 20000, 'cancelled');
    await confirm();
    expect(sent).toHaveLength(0);
  });

  it('a failing channel does not undo the confirmation', async () => {
    const { confirm } = await setup('transfer', 20000);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const res = await confirm();
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).payment_status).toBe('verified');
  });

  it.each([
    ['rejected', null],
    ['submitted', 'โอนจากบัญชีผู้จอง'],
  ])('confirming from %s leaves note %s', async (before, after) => {
    const { confirm, db, id } = await setup('transfer', 20000);
    await db.prepare('UPDATE bookings SET payment_status = ?, payment_note = ? WHERE id = ?').bind(before, after ?? 'สลิปไม่ชัด', id).run();
    await confirm();
    const row = await db.prepare('SELECT payment_note FROM bookings WHERE id = ?').bind(id).first<{ payment_note: string | null }>();
    expect(row?.payment_note ?? null).toBe(after);
  });

  it('Telegram: one message saying the deposit arrived', async () => {
    process.env.TELEGRAM_ENCRYPTION_KEY = 'unit-test-key';
    const { sent, confirm, cookie } = await setup('cash', 20000);
    const saved = await telegramPUT(new NextRequest('http://localhost:3000/api/admin/telegram', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ token: '123456789:' + 'A'.repeat(35), chat_id: '-1001234567890' }),
    }));
    expect(saved.status).toBe(200);
    sent.length = 0;
    await confirm();
    const messages = sent.filter((b) => b.includes('chat_id'));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('ได้รับมัดจำแล้ว');
    expect(messages[0]).toContain('ยอดคงเหลือ: 15,000 บาท');
    expect(messages[0]).not.toContain('รอรับเงินสด');
  });
});
