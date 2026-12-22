import { describe, it, expect, afterEach, vi } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic } from '../lib/booking-service';
import { sendBookingApprovedEmail, sendBookingReceivedEmail } from '../lib/email-service';
import { pendingText, approvedText } from '../lib/telegram-service';
import { buildLinePendingFlexMessage, buildLineFlexMessage } from '../lib/line-service';
import { BookingWithDetails } from '../lib/line-service';
import { CASH_PAYMENT_INFO, CreateBookingPayload } from '../lib/types';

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
