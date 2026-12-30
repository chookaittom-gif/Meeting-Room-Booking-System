import { describe, it, expect, afterEach, vi } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { createBookingAtomic, updatePendingBooking } from '../lib/booking-service';
import { saveTelegramConfig, sendTelegramEditedNotification, sendTelegramMonthlySummary, sendTelegramMonthlyPdf, sendTelegramTestPing, sendTelegramDailyApprovedSummary, pendingText, monthlyMessage } from '../lib/telegram-service';
import { CreateBookingPayload } from '../lib/types';
import { NextRequest } from 'next/server';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { isMonthlyReportDay } from '../lib/report-pdf';
import { flushLineQueue, sendLineTestPing, attachGroupMenus, buildLinePendingFlexMessage } from '../lib/line-service';
import { saveRoomFeeOverrides } from '../lib/room-fees';
import { sendSampleEmails } from '../lib/email-samples';
import { TERMS_VERSION } from '../lib/terms';
import { POST as bookingPOST } from '../app/api/bookings/route';
import { PATCH as editPATCH } from '../app/api/admin/bookings/[id]/route';
import { POST as selfCancel } from '../app/api/bookings/self-cancel/route';

const KEY = 'unit-test-key';
// 09:00 Bangkok on the 10th of next month
const today = new Date();
const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 10, 2) / 1000;
const payload = (): CreateBookingPayload => ({
  request_key: crypto.randomUUID(), room_id: 'floor7', activity_name: 'ทดสอบ', coordinator_name: 'สมชาย',
  coordinator_phone: '0812345678', meeting_type: 'internal', attendees_count: 10, staff_count: 2,
  table_layout: 'classroom', vvip_seats: 0, vip_seats: 0, starts_at: start, ends_at: start + 3 * 3600, items: [],
});

describe('Phase 38: auto approval, room change alert, monthly report', () => {
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.TELEGRAM_ENCRYPTION_KEY; });

  async function setup() {
    process.env.TELEGRAM_ENCRYPTION_KEY = KEY;
    const db = createMemoryD1Database();
    applyAllMigrations(db);
    await saveTelegramConfig(db, '123456789:' + 'A'.repeat(35), '-1001234567890', 'bot', KEY);
    const texts: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      texts.push(JSON.parse(String(init?.body)).text);
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
    }));
    const { booking } = await createBookingAtomic(db, payload());
    return { db, booking, texts };
  }

  it('a free room is approved at once', async () => {
    const { booking } = await setup();
    expect(booking.status).toBe('approved');
  });

  it('an admin room change on an approved booking sends one room-change message', async () => {
    const { db, booking, texts } = await setup();
    const res = await updatePendingBooking(db, booking.id, { ...payload(), room_id: 'floor2', coordinator_phone: '0899999999', table_layout: 'ushape' } as never, 'admin', { allowApproved: true });
    expect(res.roomChange).toMatchObject({ from: 'floor7', to: 'floor2' });
    await sendTelegramEditedNotification(db, res.leadId, { byAdmin: 'admin', roomChange: res.roomChange, timeChange: res.timeChange });
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain('ROOM CHANGED');
    expect(texts[0]).toContain('กิจกรรม: <b>ทดสอบ</b>');
    expect(texts[0]).toContain('📅 วันที่:');
    expect(texts[0]).toContain('💵 ค่าห้อง/วัน:'); // shown even when both rooms cost the same
    expect(texts[0]).not.toContain('0899999999');
    expect(texts[0]).not.toContain('ผังห้อง');
  });

  it('a time change is reported as old and new, and only room or time changes are reported', async () => {
    const { db, booking, texts } = await setup();
    const same = await updatePendingBooking(db, booking.id, { ...payload(), coordinator_phone: '0899999999' } as never, 'admin', { allowApproved: true });
    expect([same.roomChange, same.timeChange]).toEqual([undefined, undefined]);
    const moved = await updatePendingBooking(db, booking.id, { ...payload(), starts_at: start + 3600, ends_at: start + 4 * 3600 } as never, 'admin', { allowApproved: true });
    await sendTelegramEditedNotification(db, moved.leadId, { byAdmin: 'admin', timeChange: moved.timeChange });
    expect(texts[0]).toContain('RESCHEDULED');
    expect(texts[0]).toContain('เดิม → ใหม่:');
  });

  it('detail edits are flagged for notice only on the day itself, after the 05:00 summary', async () => {
    const { db, booking, texts } = await setup();
    const edit = (change: object) => updatePendingBooking(db, booking.id, { ...payload(), ...change } as never, 'admin', { allowApproved: true });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime((start - 86400) * 1000); // the day before
      expect((await edit({ attendees_count: 11 })).todayAffected).toBe(false);
      vi.setSystemTime((start - 5 * 3600) * 1000); // 04:00, the summary is still to come
      expect((await edit({ attendees_count: 12 })).todayAffected).toBe(false);
      vi.setSystemTime((start - 3600) * 1000); // 08:00
      expect((await edit({ attendees_count: 12, coordinator_phone: '0899999999' })).detailChanges).toBeUndefined();
      // The booking form stores empty equipment as JSON; the edit form sends "". Notes are not shown in messages.
      await db.prepare('UPDATE bookings SET equipment_needed = ? WHERE id = ?').bind('{"items":[],"other":"","notes":""}', booking.id).run();
      expect((await edit({ attendees_count: 12, equipment_needed: '' })).detailChanges).toBeUndefined();
      expect((await edit({ attendees_count: 12, equipment_needed: '{"items":[],"other":"","notes":"x"}' })).detailChanges).toBeUndefined();
      const res = await edit({ attendees_count: 13, table_layout: 'ushape', items: [{ item_code: 'tea1', quantity: 15 }] });
      expect(res.todayAffected).toBe(true);
      expect(res.detailChanges).toEqual({ people: true, layout: true, food: true });
      await sendTelegramEditedNotification(db, res.leadId, { byAdmin: 'admin', detailChanges: res.detailChanges });
      expect(texts[0]).toContain('UPDATED');
      expect(texts[0]).toContain('จำนวนคน:');
      expect(texts[0]).toContain('อาหาร/เครื่องดื่ม:');
      expect(texts[0]).not.toContain('อุปกรณ์:');
    } finally {
      vi.useRealTimers();
    }
  });

  it('moving a booking clears setup time and asks to check snack times; removing snacks drops them', async () => {
    const { db, texts } = await setup();
    const { booking } = await createBookingAtomic(db, {
      ...payload(), room_id: 'floor2', table_layout: 'ushape', setup_starts_at: start - 3600,
      items: [{ item_code: 'tea1', quantity: 12 }], extra_details: { snack_times: { morning: '10:30' } },
    });
    const base = { ...payload(), room_id: 'floor2', table_layout: 'ushape', items: undefined };
    const edit = (change: object) => updatePendingBooking(db, booking.id, { ...base, ...change } as never, 'admin', { allowApproved: true });
    const moved = await edit({ starts_at: start + 3600, ends_at: start + 4 * 3600 });
    expect(moved.setupCleared).toBe(true);
    expect(moved.snackWarning).toContain('เช้า 10:30');
    await sendTelegramEditedNotification(db, moved.leadId, { byAdmin: 'admin', timeChange: moved.timeChange, setupCleared: moved.setupCleared });
    expect(texts.at(-1)).toContain('เวลาจัดเตรียมเดิมถูกยกเลิก');
    const removed = await edit({ starts_at: start + 3600, ends_at: start + 4 * 3600, items: [] });
    expect(removed.snackWarning).toBeUndefined();
    const row = await db.prepare('SELECT extra_details FROM bookings WHERE id = ?').bind(booking.id).first<{ extra_details: string | null }>();
    expect(row?.extra_details ?? '').not.toContain('snack_times');
  });

  it('an admin can set serving times; the notice shows them and the check warning stays away', async () => {
    const { db, texts } = await setup();
    const { booking } = await createBookingAtomic(db, {
      ...payload(), room_id: 'floor2', table_layout: 'ushape',
      items: [{ item_code: 'tea1', quantity: 12 }], extra_details: { snack_times: { morning: '10:30' } },
    });
    const base = { ...payload(), room_id: 'floor2', table_layout: 'ushape', items: undefined, starts_at: start + 3600, ends_at: start + 4 * 3600 };
    const edit = (snack_times: object) => updatePendingBooking(db, booking.id, { ...base, snack_times } as never, 'admin', { allowApproved: true });
    const res = await edit({ morning: '11:00', afternoon: '' });
    expect([res.snackWarning, res.detailChanges]).toEqual([undefined, { snack: true }]);
    await sendTelegramEditedNotification(db, res.leadId, { byAdmin: 'admin', detailChanges: res.detailChanges });
    expect(texts.at(-1)).toContain('เสิร์ฟอาหารว่าง: เช้า 11:00');
    expect((await edit({ morning: '11:00', afternoon: '' })).detailChanges).toBeUndefined();
    await expect(edit({ morning: '25:00' })).rejects.toThrow('เวลาเสิร์ฟ');
  });

  it('the monthly summary counts approved bookings of the current month', async () => {
    const { db, texts } = await setup();
    expect(await sendTelegramMonthlySummary(db, new Date((start + 15 * 86400) * 1000), KEY)).toEqual({ success: true });
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain('สรุปการใช้ห้องประชุม');
    expect(texts[0]).toContain('อนุมัติ: <b>1</b> รายการ');
  });

  it('the monthly summary shortens above 3 rooms and links to that month report', () => {
    const report = (n: number) => ({
      total_bookings: n, total_hours: n, cancelled_count: 0, financial: { grand_total_thb: 0 },
      rooms: Array.from({ length: 6 }, (_, i) => ({ room_id: `r${i}`, room_name: `Room ${i}`, count: i < n ? i + 1 : 0, hours: i + 1 })),
    });
    const short = monthlyMessage('2026-12', new Date(), report(3));
    expect(short.reply_markup).toBeUndefined();
    expect(short.text.match(/• Room/g)).toHaveLength(3);
    const long = monthlyMessage('2026-12', new Date(), report(4));
    expect(long.text.match(/• Room \d/g)).toEqual(['• Room 3', '• Room 2', '• Room 1']);
    expect(long.text).toContain('…และอีก 1 ห้อง');
    expect(long.reply_markup).toEqual({
      inline_keyboard: [[{ text: '📊 ดูรายงานฉบับเต็ม', url: expect.stringMatching(/\/report\?month=2026-12$/) }]],
    });
  });

  it('the monthly PDF goes out as a file, and a failed render sends nothing', async () => {
    const { db } = await setup();
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }));
    const now = new Date(Date.UTC(2026, 11, 24, 22)); // 25 Dec 05:00 Bangkok
    const render = async (month: string) => new TextEncoder().encode(`%PDF ${month}`);

    expect(await sendTelegramMonthlyPdf(db, render, now, KEY, { test: true })).toEqual({ success: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/sendDocument');
    expect(calls[0].init.headers).toBeUndefined();
    const form = calls[0].init.body as FormData;
    expect(form.get('chat_id')).toBe('-1001234567890');
    expect(form.get('caption')).toContain('[ทดสอบ]');
    const file = form.get('document') as File;
    expect(file.name).toBe('monthly-report-2026-12.pdf');
    expect(await file.text()).toBe('%PDF 2026-12');

    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await sendTelegramMonthlyPdf(db, async () => { throw new Error('boom'); }, now, KEY);
    expect(failed.success).toBe(false);
    expect(calls).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it('the monthly report day is the 30th in Bangkok, or the last day of February', () => {
    const at5am = (y: number, m: number, d: number) => isMonthlyReportDay(Date.UTC(y, m - 1, d - 1, 22));
    expect(at5am(2026, 12, 25)).toBe(false);
    expect(at5am(2026, 12, 30)).toBe(true);
    expect(at5am(2026, 12, 31)).toBe(false);
    expect(at5am(2027, 2, 28)).toBe(true);
    expect(at5am(2028, 2, 28)).toBe(false);
    expect(at5am(2028, 2, 29)).toBe(true);
  });

  it('routes: one LINE, Telegram and email on booking; admin room change alerts once; booker can cancel', async () => {
    const env = { TELEGRAM_ENCRYPTION_KEY: KEY, LINE_CHANNEL_ACCESS_TOKEN: 'line-token', LINE_GROUP_ID: 'group-1',
      GAS_BRIDGE_URL: 'https://script.google.com/macros/s/fake/exec', GAS_BRIDGE_SECRET: 'gas-secret' };
    Object.assign(process.env, env);
    try {
      const db = createMemoryD1Database();
      applyAllMigrations(db);
      setTestDatabase(db);
      await saveTelegramConfig(db, '123456789:' + 'A'.repeat(35), '-1001234567890', 'bot', KEY);
      await db.prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('payment_bank_info', ?, 0)")
        .bind(JSON.stringify({ bank_name: 'ธนาคารทดสอบ', account_number: '999-9-99999-9', account_name: 'x', qr_code_url: 'https://example.com/qr.png' })).run();
      const sent: { url: string; body: string }[] = [];
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        sent.push({ url: String(url), body: String(init?.body) });
        return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
      }));
      const to = (host: string) => sent.filter((c) => c.url.includes(host));
      const body = { ...payload(), organization_name: 'หน่วยงานทดสอบ', coordinator_email: 'a@example.com', accept_terms: true, terms_version: TERMS_VERSION };

      const created = await bookingPOST(new NextRequest('http://localhost/api/bookings', { method: 'POST', body: JSON.stringify(body) }));
      const { booking } = (await created.json()) as any;
      expect(booking.status).toBe('approved');
      await flushLineQueue(db, { token: process.env.LINE_CHANNEL_ACCESS_TOKEN, groupId: process.env.LINE_GROUP_ID }, Math.floor(Date.now() / 1000) + 16 * 60);
      expect(to('api.line.me')).toHaveLength(1);
      expect(to('api.telegram.org')).toHaveLength(1);
      const mails = to('script.google.com').filter((c) => c.body.includes('send_email'));
      expect(mails).toHaveLength(1);
      expect(mails[0].body).toContain('085-032-8101');
      expect(mails[0].body).not.toContain('999-9-99999-9');
      expect(mails[0].body).not.toContain('qr.png');

      sent.length = 0;
      const token = await createSessionToken({ adminId: 'a2', username: 'admin2', displayName: 'ผู้ดูแล', role: 'admin' });
      const edit = (change: object) => editPATCH(
        new NextRequest(`http://localhost/api/admin/bookings/${booking.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json', cookie: `admin_session=${token}` },
          body: JSON.stringify({ ...body, items: undefined, ...change }),
        }),
        { params: Promise.resolve({ id: booking.id }) }
      );
      expect((await edit({ coordinator_phone: '0899999999' })).status).toBe(200);
      expect(to('api.telegram.org')).toHaveLength(0); // other edits stay silent
      const edited = await edit({ room_id: 'floor2' });
      expect(edited.status).toBe(200);
      expect(to('api.telegram.org')).toHaveLength(1);
      expect(to('api.telegram.org')[0].body).toContain('ROOM CHANGED');

      // On the day itself the route also reports work details, but still not contact edits
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime((start - 3600) * 1000);
        const late = await createSessionToken({ adminId: 'a2', username: 'admin2', displayName: 'ผู้ดูแล', role: 'admin' });
        const editToday = (change: object) => editPATCH(
          new NextRequest(`http://localhost/api/admin/bookings/${booking.id}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json', cookie: `admin_session=${late}` },
            body: JSON.stringify({ ...body, items: undefined, room_id: 'floor2', ...change }),
          }),
          { params: Promise.resolve({ id: booking.id }) }
        );
        sent.length = 0;
        expect((await editToday({ coordinator_phone: '0888888888' })).status).toBe(200);
        expect(to('api.telegram.org')).toHaveLength(0);
        expect((await editToday({ attendees_count: 11 })).status).toBe(200);
        expect(to('api.telegram.org')).toHaveLength(1);
        expect(to('api.telegram.org')[0].body).toContain('UPDATED');
      } finally {
        vi.useRealTimers();
      }

      const cancelled = await selfCancel(new NextRequest('http://localhost/api/bookings/self-cancel', {
        method: 'POST', body: JSON.stringify({ code: booking.booking_code, phone_last4: '5678', reason: 'ติดภารกิจ' }),
      }));
      expect(cancelled.status).toBe(200);
    } finally {
      for (const k of Object.keys(env)) delete process.env[k];
    }
  });

  it('LINE, Telegram and email all show speakers and the chosen meal groups', async () => {
    const env = { TELEGRAM_ENCRYPTION_KEY: KEY, LINE_CHANNEL_ACCESS_TOKEN: 'line-token', LINE_GROUP_ID: 'group-1',
      GAS_BRIDGE_URL: 'https://script.google.com/macros/s/fake/exec', GAS_BRIDGE_SECRET: 'gas-secret' };
    Object.assign(process.env, env);
    try {
      const db = createMemoryD1Database();
      applyAllMigrations(db);
      setTestDatabase(db);
      await saveTelegramConfig(db, '123456789:' + 'A'.repeat(35), '-1001234567890', 'bot', KEY);
      const sent: { url: string; body: string }[] = [];
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        sent.push({ url: String(url), body: String(init?.body) });
        return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
      }));
      const body = {
        ...payload(), organization_name: 'หน่วยงานทดสอบ', coordinator_email: 'a@example.com', accept_terms: true, terms_version: TERMS_VERSION,
        attendees_count: 50, staff_count: 5, items: [{ item_code: 'boxed', quantity: 2 }, { item_code: 'tea1', quantity: 7 }],
        extra_details: { speaker_count: 2, food_audience: { lunch: 'speakers', snack: ['organizers', 'speakers'] } },
      };
      const created = await bookingPOST(new NextRequest('http://localhost/api/bookings', { method: 'POST', body: JSON.stringify(body) }));
      expect(created.status).toBeLessThan(300);
      await flushLineQueue(db, { token: process.env.LINE_CHANNEL_ACCESS_TOKEN, groupId: process.env.LINE_GROUP_ID }, Math.floor(Date.now() / 1000) + 16 * 60);
      for (const host of ['api.line.me', 'api.telegram.org', 'script.google.com']) {
        const text = sent.filter((c) => c.url.includes(host)).map((c) => c.body).join();
        expect(text, host).toContain('อาหารกลางวัน: เฉพาะวิทยากร (2 คน), อาหารว่าง: ผู้จัดงาน + วิทยากร (5 คน)');
        expect(text, host).toContain('รวม 55 คน (ผู้เข้าร่วม 50 + ผู้จัดงาน (ไม่รวมวิทยากร) 3 + วิทยากร 2)');
      }

      // The morning summary reads its own query: groups by name, headcounts left to the set numbers.
      sent.length = 0;
      await sendTelegramDailyApprovedSummary(db, new Date(start * 1000), KEY);
      const daily = sent.map((c) => c.body).join();
      expect(daily).toContain('จัดอาหารให้: อาหารกลางวัน: เฉพาะวิทยากร, อาหารว่าง: ผู้จัดงาน + วิทยากร');
      expect(daily).toContain('รวม 55 คน');
    } finally {
      for (const k of Object.keys(env)) delete process.env[k];
    }
  });

  it('multi-day per-day menus: meal groups show even when day 1 has no food, pending cards too', async () => {
    const env = { TELEGRAM_ENCRYPTION_KEY: KEY, LINE_CHANNEL_ACCESS_TOKEN: 'line-token', LINE_GROUP_ID: 'group-1',
      GAS_BRIDGE_URL: 'https://script.google.com/macros/s/fake/exec', GAS_BRIDGE_SECRET: 'gas-secret' };
    Object.assign(process.env, env);
    try {
      const db = createMemoryD1Database();
      applyAllMigrations(db);
      setTestDatabase(db);
      await saveTelegramConfig(db, '123456789:' + 'A'.repeat(35), '-1001234567890', 'bot', KEY);
      const sent: { url: string; body: string }[] = [];
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        sent.push({ url: String(url), body: String(init?.body) });
        return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
      }));
      const body = {
        ...payload(), organization_name: 'หน่วยงานทดสอบ', coordinator_email: 'a@example.com', accept_terms: true, terms_version: TERMS_VERSION,
        attendees_count: 50, staff_count: 5, days: 2,
        items_by_day: [[], [{ item_code: 'boxed', quantity: 2 }, { item_code: 'tea1', quantity: 7 }]],
        extra_details: { speaker_count: 2, food_audience: { lunch: 'speakers', snack: ['organizers', 'speakers'] } },
      };
      const created = await bookingPOST(new NextRequest('http://localhost/api/bookings', { method: 'POST', body: JSON.stringify(body) }));
      expect(created.status).toBeLessThan(300);
      const groups = 'อาหารกลางวัน: เฉพาะวิทยากร (2 คน), อาหารว่าง: ผู้จัดงาน + วิทยากร (5 คน)';
      await flushLineQueue(db, { token: process.env.LINE_CHANNEL_ACCESS_TOKEN, groupId: process.env.LINE_GROUP_ID }, Math.floor(Date.now() / 1000) + 16 * 60);
      for (const host of ['api.line.me', 'api.telegram.org', 'script.google.com']) {
        expect(sent.filter((c) => c.url.includes(host)).map((c) => c.body).join(), host).toContain(groups);
      }

      // The API response is trimmed (no phone), so build the pending messages from the stored row.
      const booking = (await db.prepare('SELECT * FROM bookings WHERE day_index = 1').first<any>())!;
      await attachGroupMenus(db, booking);
      expect(pendingText(booking)).toContain(groups);
      expect(JSON.stringify(buildLinePendingFlexMessage(booking))).toContain(groups);
    } finally {
      for (const k of Object.keys(env)) delete process.env[k];
    }
  });

  it('the sample email uses the current food prices', async () => {
    const { db } = await setup();
    await db.prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('food_catalog_overrides', ?, 0)")
      .bind(JSON.stringify({ boxed: { unitPrice: 777 } })).run();
    const env = { GAS_BRIDGE_URL: 'https://script.google.com/macros/s/fake/exec', GAS_BRIDGE_SECRET: 'gas-secret' };
    Object.assign(process.env, env);
    const mails: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      mails.push(String(init?.body));
      return new Response(JSON.stringify({ ok: true, success: true }), { status: 200 });
    }));
    try {
      await sendSampleEmails(db, 'a@example.com');
    } finally {
      for (const k of Object.keys(env)) delete process.env[k];
    }
    expect(mails.join()).toContain((777 * 55).toLocaleString('th-TH'));
  });

  it('send-sample buttons use current prices, are marked as samples and record nothing', async () => {
    const { db, texts } = await setup();
    await saveRoomFeeOverrides(db, { aviation4: { seminar: { dailyRate: 8000, halfDayRate: 4321, deposit: 1234 } } });
    const count = async (table: string) => (await db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).first<{ c: number }>())!.c;
    const before = [await count('bookings'), await count('line_notifications')];

    expect(await sendTelegramTestPing(db, 'admin')).toEqual({ success: true });
    expect(texts).toHaveLength(4);
    expect(texts.every((t) => t.includes('[ทดสอบ]'))).toBe(true);
    expect(texts.join()).toContain('ROOM CHANGED');
    expect(texts[0]).toContain('4,321'); // half-day rate from the override
    expect(texts.join()).not.toContain('สมชาย'); // the real booking of this database never appears

    const pushed: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      pushed.push(String(init?.body));
      return new Response('{}', { status: 200 });
    }));
    Object.assign(process.env, { LINE_CHANNEL_ACCESS_TOKEN: 'line-token', LINE_GROUP_ID: 'group-1' });
    try {
      expect(await sendLineTestPing(db, 'admin')).toEqual({ success: true });
    } finally {
      delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
      delete process.env.LINE_GROUP_ID;
    }
    expect(pushed).toHaveLength(1);
    // LINE rejects a card with an empty or missing text node
    const walk = (node: any): void => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'text' && !node.contents) expect(node.text).toEqual(expect.stringMatching(/\S/));
      Object.values(node).forEach(walk);
    };
    walk(JSON.parse(pushed[0]));
    expect(pushed[0]).not.toMatch(/undefined|NaN/);
    expect(pushed[0]).toContain('[ทดสอบ]');
    expect(pushed[0]).toContain('BK-SAMPLE-01');
    expect([await count('bookings'), await count('line_notifications')]).toEqual(before);
  });
});
