import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { POST } from '../app/api/bookings/status-lookup/route';
import { createBookingAtomic, updateBookingStatus } from '../lib/booking-service';
import { CreateBookingPayload, baseBookingCode } from '../lib/types';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;
const PHONE = '0891234567';
const LAST4 = '4567';

/** Valid 13-digit tax ID from 12 digits (mod-11 check digit). */
function withCheckDigit(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (13 - i);
  return first12 + String((11 - (sum % 11)) % 10);
}
const TAX_ID = withCheckDigit('010553600031');

describe('Phase 17: public booking status lookup', () => {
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
    activity_name: 'สัมมนาเครือข่าย',
    coordinator_name: 'ชื่อลับ นามสกุลลับ',
    coordinator_phone: PHONE,
    coordinator_email: 'secret@example.go.th',
    coordinator_line_id: 'secret-line',
    organization_name: 'หน่วยงานลับ',
    meeting_type: 'seminar',
    attendees_count: 50,
    staff_count: 5,
    table_layout: 'theater',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [{ item_code: 'lunch_set', quantity: 2 }],
    invoice: { name: 'ชื่อใบเสร็จลับ', address: 'ที่อยู่ลับ', tax_id: TAX_ID, branch: 'สำนักงานใหญ่' },
    ...o,
  });

  const lookup = (body: unknown, ip = '1.1.1.1') =>
    POST(
      new NextRequest('http://localhost/api/bookings/status-lookup', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'cf-connecting-ip': ip },
      })
    );

  const make = async (o: Partial<CreateBookingPayload> = {}) => (await createBookingAtomic(db, payload(o))).booking;

  it('17.0 returns the setup time (null when none) so the booker sees when the room opens', async () => {
    const withSetup = await make({ setup_starts_at: nine - 2 * H });
    const plain = await make({ request_key: crypto.randomUUID(), starts_at: nine + 24 * H, ends_at: nine + 27 * H });
    const a = (await (await lookup({ code: withSetup.booking_code, phone_last4: LAST4 })).json()) as any;
    const b = (await (await lookup({ code: plain.booking_code, phone_last4: LAST4 })).json()) as any;
    expect(a.booking.setup_starts_at).toBe(nine - 2 * H);
    expect(b.booking.setup_starts_at).toBeNull();
  });

  it('17.1 correct code + last 4 digits returns status, time and amounts but no personal data', async () => {
    const b = await make();
    const res = await lookup({ code: b.booking_code, phone_last4: LAST4 });
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.booking).toMatchObject({
      booking_code: b.booking_code,
      status: 'pending',
      activity_name: 'สัมมนาเครือข่าย',
      room_id: 'floor2',
      starts_at: nine,
      ends_at: nine + 3 * H,
      days_total: 1,
      room_fee_total_thb: 7500,
      deposit_thb: 7500,
    });
    expect(data.booking.food_total_thb).toBe(b.total_price_thb);
    expect(data.booking.grand_total_thb).toBe(7500 + b.total_price_thb);
    const raw = JSON.stringify(data);
    for (const secret of ['ชื่อลับ', PHONE, 'secret@example', 'secret-line', 'หน่วยงานลับ', 'ที่อยู่ลับ', TAX_ID]) {
      expect(raw).not.toContain(secret);
    }
  });

  it('17.2 wrong digits and unknown code give the same 404 message (no code enumeration)', async () => {
    const b = await make();
    const wrongDigits = await lookup({ code: b.booking_code, phone_last4: '0000' });
    const unknownCode = await lookup({ code: 'BK-202611-ZZZZ', phone_last4: LAST4 });
    expect(wrongDigits.status).toBe(404);
    expect(unknownCode.status).toBe(404);
    expect(await wrongDigits.json()).toEqual(await unknownCode.json());
  });

  it('17.3 malformed input is 400 and does not count as a failed attempt', async () => {
    const b = await make();
    for (let i = 0; i < 15; i++) {
      expect((await lookup({ code: 'nonsense', phone_last4: LAST4 })).status).toBe(400);
      expect((await lookup({ code: b.booking_code, phone_last4: '12' })).status).toBe(400);
    }
    expect((await lookup({ code: b.booking_code, phone_last4: LAST4 })).status).toBe(200);
    expect((await lookup({})).status).toBe(400);
  });

  it('17.4 after 10 failures an IP gets 429 (+Retry-After), even with correct data; other IPs unaffected', async () => {
    const b = await make();
    for (let i = 0; i < 10; i++) {
      expect((await lookup({ code: b.booking_code, phone_last4: '000' + (i % 9) }, '9.9.9.9')).status).toBe(404);
    }
    const blocked = await lookup({ code: b.booking_code, phone_last4: LAST4 }, '9.9.9.9');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(((await blocked.json()) as any).code).toBe('RATE_LIMITED');

    expect((await lookup({ code: b.booking_code, phone_last4: LAST4 }, '8.8.8.8')).status).toBe(200);
  });

  it('17.5 per-code cap: 30 failures spread over many IPs lock that code for everyone', async () => {
    const b = await make();
    for (let i = 0; i < 30; i++) {
      expect((await lookup({ code: b.booking_code, phone_last4: '0000' }, `10.0.0.${i}`)).status).toBe(404);
    }
    expect((await lookup({ code: b.booking_code, phone_last4: LAST4 }, '10.0.1.1')).status).toBe(429);
  });

  it('17.6 successful lookups are never counted against the limit', async () => {
    const b = await make();
    for (let i = 0; i < 25; i++) {
      expect((await lookup({ code: b.booking_code, phone_last4: LAST4 })).status).toBe(200);
    }
  });

  it('17.7 multi-day: any day code resolves to the group; totals cover every day, deposit once', async () => {
    const b = await make({ days: 3 });
    const res = await lookup({ code: `${b.booking_code}-D2`.toLowerCase(), phone_last4: LAST4 });
    expect(res.status).toBe(200);
    const bk = ((await res.json()) as any).booking;
    expect(bk.booking_code).toBe(b.booking_code);
    expect(bk.days_total).toBe(3);
    expect(bk.room_fee_total_thb).toBe(22500);
    expect(bk.deposit_thb).toBe(7500);
    expect(bk.food_total_thb).toBe(b.total_price_thb * 3);
  });

  it('17.8 reports a rejection reason only for rejected requests', async () => {
    const a = await make();
    await updateBookingStatus(db, a.id, 'pending', 'rejected', 'a1', 'ห้องถูกใช้ในงานพิธี');
    const rej = ((await (await lookup({ code: a.booking_code, phone_last4: LAST4 })).json()) as any).booking;
    expect(rej).toMatchObject({ status: 'rejected', reject_reason: 'ห้องถูกใช้ในงานพิธี' });

    const c = await make({ starts_at: nine + 86400 * 3, ends_at: nine + 86400 * 3 + 3 * H });
    await updateBookingStatus(db, c.id, 'pending', 'cancelled', 'a1', 'ข้อมูลภายใน');
    const can = ((await (await lookup({ code: c.booking_code, phone_last4: LAST4 })).json()) as any).booking;
    expect(can.status).toBe('cancelled');
    expect(can.reject_reason).toBeNull();
    expect(JSON.stringify(can)).not.toContain('ข้อมูลภายใน');
  });

  it('17.9 stores only a hash of the IP, never the raw address', async () => {
    const b = await make();
    await lookup({ code: b.booking_code, phone_last4: '0000' }, '203.0.113.77');
    const { results } = await db.prepare('SELECT key FROM status_lookup_attempts').all<{ key: string }>();
    expect(results.length).toBe(2);
    expect(results.some((r) => r.key.startsWith('ip:') && !r.key.includes('203.0.113.77'))).toBe(true);
    expect(results.some((r) => r.key === `code:${b.booking_code}`)).toBe(true);
  });

  it('17.10 shows the food item list; a booking without food returns null', async () => {
    const withFood = await make();
    const a = ((await (await lookup({ code: withFood.booking_code, phone_last4: LAST4 })).json()) as any).booking;
    expect(a.catering_items).toMatch(/\(2 ชุด\)/);

    const noFood = await make({ items: [], starts_at: nine + 86400 * 3, ends_at: nine + 86400 * 3 + 3 * H });
    const b = ((await (await lookup({ code: noFood.booking_code, phone_last4: LAST4 })).json()) as any).booking;
    expect(b.catering_items).toBeNull();
  });

  it('17.11 exposes payment_status and admin payment_note (rejected/verified) without leaking token or slip url', async () => {
    const b = await make();
    await updateBookingStatus(db, b.id, 'pending', 'approved', 'a1');
    await db
      .prepare(
        `UPDATE bookings SET
           payment_token = 'secret-pay-token-1234',
           payment_status = 'submitted',
           payment_slip_url = 'https://lh3.googleusercontent.com/d/secret-slip',
           payment_note = 'หมายเหตุผู้โอน'
         WHERE id = ?`
      )
      .bind(b.id)
      .run();

    const submitted = ((await (await lookup({ code: b.booking_code, phone_last4: LAST4 })).json()) as any).booking;
    expect(submitted.payment_status).toBe('submitted');
    expect(submitted.payment_note).toBeNull();
    expect(submitted.payment_verified_at).toBeNull();
    expect(JSON.stringify(submitted)).not.toContain('secret-pay-token-1234');
    expect(JSON.stringify(submitted)).not.toContain('secret-slip');

    await db
      .prepare(`UPDATE bookings SET payment_status = 'rejected', payment_note = 'สลิปเบลอ อ่านยอดไม่ชัด' WHERE id = ?`)
      .bind(b.id)
      .run();
    const rejected = ((await (await lookup({ code: b.booking_code, phone_last4: LAST4 })).json()) as any).booking;
    expect(rejected.payment_status).toBe('rejected');
    expect(rejected.payment_note).toBe('สลิปเบลอ อ่านยอดไม่ชัด');
    expect(rejected.payment_verified_at).toBeNull();

    await db
      .prepare(`UPDATE bookings SET payment_status = 'verified', payment_note = 'รับเงินสดหน้าเคาน์เตอร์', payment_verified_at = 1797500000 WHERE id = ?`)
      .bind(b.id)
      .run();
    const verified = ((await (await lookup({ code: b.booking_code, phone_last4: LAST4 })).json()) as any).booking;
    expect(verified.payment_status).toBe('verified');
    expect(verified.payment_note).toBe('รับเงินสดหน้าเคาน์เตอร์');
    expect(verified.payment_verified_at).toBe(1797500000);
  });
});

describe('booking codes whose random part looks like a day suffix', () => {
  it('keeps BK-202612-D234 whole and still strips a real -D2 suffix', () => {
    expect(baseBookingCode('BK-202612-D234')).toBe('BK-202612-D234');
    expect(baseBookingCode('BK-202612-D234-D2')).toBe('BK-202612-D234');
    expect(baseBookingCode('BK-202612-ABCD-D2')).toBe('BK-202612-ABCD');
  });
});
