import { describe, it, expect, afterEach, vi } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic } from '../lib/booking-service';
import { sendBookingApprovedEmail, sendBookingReceivedEmail } from '../lib/email-service';
import { pendingText, approvedText } from '../lib/telegram-service';
import { buildLinePendingFlexMessage, buildLineFlexMessage } from '../lib/line-service';
import { BookingWithDetails } from '../lib/line-service';
import { CASH_PAYMENT_INFO, CreateBookingPayload } from '../lib/types';
import { formatFoodAudience, notificationExtras } from '../lib/booking-extras';

const start = Math.floor(Date.now() / 1000 / 86400 + 10) * 86400 + 2 * 3600;
const payload = (method: 'cash' | 'transfer'): CreateBookingPayload => ({
  request_key: crypto.randomUUID(), room_id: 'floor7', activity_name: 'ทดสอบ', coordinator_name: 'สมชาย',
  coordinator_phone: '0812345678', coordinator_email: 'a@example.com', meeting_type: 'seminar', attendees_count: 10,
  staff_count: 2, table_layout: 'classroom', vvip_seats: 0, vip_seats: 0, starts_at: start, ends_at: start + 3 * 3600,
  items: [], payment_method: method,
});

describe('Phase 35: payment method in approval email and chat messages', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GAS_BRIDGE_URL;
    delete process.env.GAS_BRIDGE_SECRET;
  });

  it.each(['cash', 'transfer'] as const)('%s', async (method) => {
    const db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
    process.env.GAS_BRIDGE_URL = 'https://script.google.com/macros/s/test-bridge/exec';
    process.env.GAS_BRIDGE_SECRET = 'test-secret-123';
    const sent: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));

    await db.prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('payment_bank_info', ?, 0)").bind(JSON.stringify({ bank_name: 'ธนาคารกรุงไทย', account_number: '000-1-23456-7' })).run();
    const { booking } = await createBookingAtomic(db, payload(method));
    await sendBookingReceivedEmail(db, booking.id);
    const received = sent.find((c) => c.action === 'send_email');
    const chosen = `${method === 'cash' ? 'เงินสด' : 'โอนเงิน'}`;
    expect(received.htmlBody).toContain(`ช่องทางชำระเงินที่เลือก: <strong>${chosen}</strong>`);
    expect(received.textBody).toContain(`ช่องทางชำระเงินที่เลือก: ${chosen}`);
    sent.length = 0;

    await sendBookingApprovedEmail(db, booking.id);
    const mail = sent.find((c) => c.action === 'send_email');
    for (const body of [mail.htmlBody, mail.textBody]) {
      expect(body).toContain('/pay?token=');
      expect(body).toContain('กำหนดชำระ:');
    }
    for (const body of [mail.htmlBody, mail.textBody]) {
      expect(body).toContain(`ช่องทางชำระเงิน: ${method === 'cash' ? 'เงินสด' : 'โอนเงิน'}`);
    }
    if (method === 'cash') {
      expect(mail.htmlBody).toContain(CASH_PAYMENT_INFO);
      expect(mail.textBody).toContain(CASH_PAYMENT_INFO);
      expect(mail.htmlBody + mail.textBody).not.toMatch(/000-1-23456-7|ธนาคารกรุงไทย|หน้าแนบสลิป/);
    } else {
      expect(mail.htmlBody).toContain('000-1-23456-7');
      expect(mail.htmlBody).not.toContain(CASH_PAYMENT_INFO);
    }

    const row = (await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(booking.id).first()) as unknown as BookingWithDetails;
    const full = { ...row, items: [] } as BookingWithDetails;
    const label = method === 'cash' ? 'เงินสด' : 'โอนเงิน';
    for (const text of [pendingText(full), approvedText(full), JSON.stringify(buildLinePendingFlexMessage(full)), JSON.stringify(buildLineFlexMessage(full))]) {
      expect(text).toContain('ช่องทางชำระเงิน');
      expect(text).toContain(label);
    }
  });
});

describe('Phase 35: who the food is for', () => {
  const base = { attendees_count: 50, staff_count: 5 };
  const meals = [{ item_code: 'boxed' }, { item_code: 'tea1' }];
  const extra = (food_audience: object) => JSON.stringify({ food_audience });

  it('names every ordered meal with its headcount, including everyone', () => {
    // No stored choice (also every old row) means everyone
    expect(formatFoodAudience({ ...base, items: meals })).toBe('อาหารกลางวัน: ทั้งหมด (55 คน), อาหารว่าง: ทั้งหมด (55 คน)');
    expect(formatFoodAudience({ ...base, items: meals, extra_details: extra({ lunch: 'organizers', snack: 'participants' }) }))
      .toBe('อาหารกลางวัน: เฉพาะผู้จัดงาน (5 คน), อาหารว่าง: เฉพาะผู้เข้าร่วม (50 คน)');
    // Multi-day: a meal ordered on a later day counts
    expect(formatFoodAudience({ ...base, items: [], day_menus: [{ items: [] }, { items: [{ item_code: 'boxed' }] }] }))
      .toBe('อาหารกลางวัน: ทั้งหมด (55 คน)');
  });

  it('can leave the headcounts out', () => {
    expect(formatFoodAudience({ ...base, items: meals }, false)).toBe('อาหารกลางวัน: ทั้งหมด, อาหารว่าง: ทั้งหมด');
  });

  it('says nothing when no food is ordered', () => {
    expect(formatFoodAudience({ ...base, items: [] })).toBeNull();
    // A stored choice for a meal not served that day (multi-day copies extra_details) stays hidden
    const lunchOnly = extra({ lunch: 'participants' });
    expect(formatFoodAudience({ ...base, extra_details: lunchOnly })).toBeNull();
    expect(formatFoodAudience({ ...base, items: [{ item_code: 'tea1' }], extra_details: lunchOnly })).toBe('อาหารว่าง: ทั้งหมด (55 คน)');
    expect(notificationExtras({ ...base }).map((r) => r.label)).not.toContain('จัดอาหารให้');
  });
});

