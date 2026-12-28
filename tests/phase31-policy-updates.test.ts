import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import {
  createBookingAtomic,
  calculateRoomFee,
  updateBookingMeetingType,
  ValidationError,
} from '../lib/booking-service';
import { flushLineQueue } from '../lib/line-service';
import { mergeRoomFeeCatalog, saveRoomFeeOverrides } from '../lib/room-fees';
import {
  ROOM_CATALOG,
  CreateBookingPayload,
  resolveRoomRateTier,
  isMeetingTypeAllowedForRoom,
} from '../lib/types';
import {
  saveTelegramConfig,
  sendTelegramDailyApprovedSummary,
  buildDailyApprovedSummaryMessages,
} from '../lib/telegram-service';
import { PATCH as statusPATCH } from '../app/api/bookings/[id]/status/route';
import { POST as telegramPOST } from '../app/api/admin/telegram/route';

const H = 3600;
const DAY = 86400;

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const tomorrowNine = Math.floor(t.getTime() / 1000);

describe('Phase 31: 7 policy & feature updates', () => {
  let db: D1Database;
  let adminToken: string;
  let superToken: string;

  beforeEach(async () => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
    setTestDatabase(db);
    adminToken = await createSessionToken({
      adminId: 'admin_user',
      username: 'admin_user',
      displayName: 'ผู้ดูแลระบบ',
      role: 'admin',
    });
    superToken = await createSessionToken({
      adminId: 'admin_chookait',
      username: 'chookait',
      displayName: 'ชูเกียรติ',
      role: 'superadmin',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.TELEGRAM_ENCRYPTION_KEY;
    delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
    delete process.env.LINE_GROUP_ID;
    delete process.env.GAS_BRIDGE_URL;
    delete process.env.GAS_BRIDGE_SECRET;
  });

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'กิจกรรมทดสอบ',
    coordinator_name: 'สมศรี ประสานงาน',
    coordinator_phone: '0891234567',
    coordinator_email: 'coord@dusit.ac.th',
    organization_name: 'หน่วยงานทดสอบ',
    accept_terms: true,
    meeting_type: 'seminar',
    attendees_count: 20,
    staff_count: 2,
    table_layout: 'theater',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: tomorrowNine,
    ends_at: tomorrowNine + 3 * H,
    items: [],
    ...o,
  });

  it('31.1 Item 1: wedding allowed only in floor2 & floor7; rejected on hybridLearning, aviation4, teak', async () => {
    expect(isMeetingTypeAllowedForRoom('floor2', 'wedding')).toBe(true);
    expect(isMeetingTypeAllowedForRoom('floor7', 'wedding')).toBe(true);
    for (const r of ['hybridLearning', 'aviation4', 'teak']) {
      expect(isMeetingTypeAllowedForRoom(r, 'wedding')).toBe(false);
      await expect(
        createBookingAtomic(
          db,
          payload({
            room_id: r,
            meeting_type: 'wedding',
            table_layout: 'boardroom',
            attendees_count: 10,
          })
        )
      ).rejects.toThrow(/ห้องประชุมอาคารประถมศึกษา ชั้น 7 และห้องประชุมอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2/);
    }

    const { booking: owl } = await createBookingAtomic(
      db,
      payload({ room_id: 'hybridLearning', table_layout: 'boardroom', meeting_type: 'seminar', attendees_count: 20 })
    );
    await expect(updateBookingMeetingType(db, owl.id, 'wedding', 'admin_user')).rejects.toThrow(
      /ห้องประชุมอาคารประถมศึกษา ชั้น 7 และห้องประชุมอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2/
    );

    const { booking: f2 } = await createBookingAtomic(
      db,
      payload({ room_id: 'floor2', meeting_type: 'wedding', starts_at: tomorrowNine + DAY, ends_at: tomorrowNine + DAY + 8 * H })
    );
    expect(f2.meeting_type).toBe('wedding');
  });

  it('31.2 Item 2: half-day (<= 4h) vs full-day (> 4h) rates and admin overrides', async () => {
    expect(resolveRoomRateTier(3.5 * H)).toBe('half_day');
    expect(resolveRoomRateTier(4 * H)).toBe('half_day');
    expect(resolveRoomRateTier(4.5 * H)).toBe('full_day');
    expect(resolveRoomRateTier(8 * H)).toBe('full_day');

    expect(calculateRoomFee('floor2', 'seminar', undefined, 'half_day').roomFee).toBe(7500);
    expect(calculateRoomFee('floor2', 'seminar', undefined, 'full_day').roomFee).toBe(15000);

    // Custom admin halfDayRate override + legacy fallback (no halfDayRate in JSON)
    await saveRoomFeeOverrides(db, {
      floor2: {
        seminar: { dailyRate: 16000, halfDayRate: 9000, deposit: 5000 },
        wedding: { dailyRate: 24000, halfDayRate: 14000, deposit: 10000 },
      },
    });
    const { booking: halfB } = await createBookingAtomic(
      db,
      payload({ room_id: 'floor2', starts_at: tomorrowNine, ends_at: tomorrowNine + 4 * H })
    );
    const { booking: fullB } = await createBookingAtomic(
      db,
      payload({
        room_id: 'floor2',
        starts_at: tomorrowNine + DAY,
        ends_at: tomorrowNine + DAY + 5 * H,
      })
    );
    expect(halfB.room_fee_thb).toBe(9000);
    expect(halfB.deposit_thb).toBe(5000);
    expect(fullB.room_fee_thb).toBe(16000);
    expect(fullB.deposit_thb).toBe(5000);

    const legacyMerged = mergeRoomFeeCatalog({ floor7: { seminar: { dailyRate: 28000, deposit: 12000 } } });
    expect(legacyMerged.floor7.seminar.halfDayRate).toBe(14000);
  });

  it('31.3 Item 3: daily 05:00 Telegram summary sends only when approved bookings exist today', async () => {
    const KEY = '0123456789abcdef0123456789abcdef';
    process.env.TELEGRAM_ENCRYPTION_KEY = KEY;
    const tgCalls: any[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        tgCalls.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
        return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
      })
    );

    await saveTelegramConfig(db, '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11', '-100999888', 'bot', KEY);

    // 1. Target day: tomorrow (05:00 ICT = 22:00 UTC previous calendar day, so pass Date at 05:00 ICT of tomorrow)
    const runAtTomorrow0500 = new Date((tomorrowNine - 4 * H) * 1000); // 05:00 ICT on tomorrow's date

    // No bookings on target date -> sends NOTHING
    const emptyRes = await sendTelegramDailyApprovedSummary(db, runAtTomorrow0500, KEY);
    expect(emptyRes).toEqual({ success: true, sent: false, count: 0, skipped: true });
    expect(tgCalls).toHaveLength(0);

    // Create 1 pending (must be ignored), 1 approved today, 1 approved next day (ignored)
    const { booking: pendingB } = await createBookingAtomic(
      db,
      payload({
        room_id: 'hybridLearning',
        table_layout: 'boardroom',
        activity_name: 'รออนุมัติไม่ควรขึ้น',
        starts_at: tomorrowNine,
        ends_at: tomorrowNine + 3 * H,
      })
    );
    const { booking: approvedB } = await createBookingAtomic(
      db,
      payload({
        room_id: 'floor2',
        activity_name: 'สัมมนาประจำวัน',
        starts_at: tomorrowNine,
        ends_at: tomorrowNine + 7 * H,
        setup_starts_at: tomorrowNine - H,
      })
    );
    const { booking: nextDayB } = await createBookingAtomic(
      db,
      payload({
        room_id: 'floor7',
        activity_name: 'งานวันถัดไป',
        starts_at: tomorrowNine + DAY,
        ends_at: tomorrowNine + DAY + 3 * H,
      })
    );

    await db.prepare(`UPDATE bookings SET status = 'approved' WHERE id IN (?, ?)`).bind(approvedB.id, nextDayB.id).run();

    // Test with encryptionSecretOverride (Worker scheduled() path where env is passed explicitly)
    delete process.env.TELEGRAM_ENCRYPTION_KEY;
    const sentRes = await sendTelegramDailyApprovedSummary(db, runAtTomorrow0500, KEY);
    expect(sentRes).toEqual({ success: true, sent: true, count: 1 });
    expect(tgCalls).toHaveLength(1);
    const text = tgCalls[0].body.text as string;
    expect(text).toContain('สรุปรายการจองห้องประชุมวันนี้');
    expect(text).toContain('สัมมนาประจำวัน');
    expect(text).toContain('08:00 น.');
    expect(text).toContain('ค้างอนุมัติวันนี้ <b>1</b> รายการ');
    expect(text).not.toContain(pendingB.activity_name);
    expect(text).not.toContain(nextDayB.activity_name);

    // Also test superadmin POST /api/admin/telegram { action: 'daily_summary' } when today has 0 approved bookings -> sends 2-item mockup without writing DB
    process.env.TELEGRAM_ENCRYPTION_KEY = KEY;
    const beforeCount = ((await db.prepare('SELECT COUNT(*) as c FROM bookings').first<{ c: number }>())?.c ?? 0);
    tgCalls.length = 0;
    const apiRes = await telegramPOST(
      new NextRequest('http://localhost:3000/api/admin/telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${superToken}` },
        body: JSON.stringify({ action: 'daily_summary' }),
      })
    );
    expect(apiRes.status).toBe(200);
    const apiJson = (await apiRes.json()) as any;
    expect(apiJson.sent).toBe(true);
    expect(apiJson.count).toBe(2);
    expect(apiJson.isMockup).toBe(true);
    expect(tgCalls).toHaveLength(1);
    const mockText = tgCalls[0].body.text as string;
    expect(mockText).toContain('🧪');
    expect(mockText).toContain('BK-MOCK-001');
    expect(mockText).not.toContain('💰');
    expect(mockText).not.toContain('💰');
    if (process.env.PRINT_SUMMARY) process.stdout.write(mockText + '\n');
    expect(mockText).toContain('code=BK-MOCK-001&amp;open=1');
    expect(mockText).toContain('โต๊ะ:');
    expect(mockText).toContain('โสต:');
    expect(mockText).toContain('อาหาร:');
    expect(mockText).toContain('พิเศษ:');
    expect(mockText).toContain('สรุปรายการจองห้องประชุมวันนี้');
    const afterCount = ((await db.prepare('SELECT COUNT(*) as c FROM bookings').first<{ c: number }>())?.c ?? 0);
    expect(afterCount).toBe(beforeCount);
  });

  it('31.3b: pending-only alert, cross-day advance setup section, and 15-item message chunking', async () => {
    const KEY = '0123456789abcdef0123456789abcdef';
    process.env.TELEGRAM_ENCRYPTION_KEY = KEY;
    const tgCalls: any[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        tgCalls.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
        return new Response(JSON.stringify({ ok: true, result: { message_id: tgCalls.length } }), { status: 200 });
      })
    );
    await saveTelegramConfig(db, '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11', '-100999888', 'bot', KEY);

    const runAtTomorrow0500 = new Date((tomorrowNine - 4 * H) * 1000);

    // 1. Only pending booking tomorrow -> sends standalone pending alert
    await createBookingAtomic(
      db,
      payload({
        room_id: 'hybridLearning',
        table_layout: 'boardroom',
        activity_name: 'งานค้างอนุมัติ',
        starts_at: tomorrowNine,
        ends_at: tomorrowNine + 2 * H,
      })
    );
    const pendingOnly = await sendTelegramDailyApprovedSummary(db, runAtTomorrow0500, KEY);
    expect(pendingOnly).toEqual({ success: true, sent: true, count: 0 });
    expect(tgCalls).toHaveLength(1);
    expect(tgCalls[0].body.text).toContain('แจ้งเตือนรายการค้างอนุมัติวันนี้');
    expect(tgCalls[0].body.text).toContain('<b>1</b> รายการ');

    // 2. Approved booking the day after tomorrow with setup_starts_at on tomorrow evening -> appears in advance setup section
    tgCalls.length = 0;
    const { booking: advB } = await createBookingAtomic(
      db,
      payload({
        room_id: 'floor7',
        activity_name: 'จัดเตรียมล่วงหน้าข้ามวัน',
        starts_at: tomorrowNine + DAY,
        ends_at: tomorrowNine + DAY + 4 * H,
        setup_starts_at: tomorrowNine + 8 * H, // 17:00 on tomorrow
      })
    );
    await db.prepare(`UPDATE bookings SET status = 'approved' WHERE id = ?`).bind(advB.id).run();
    const advRes = await sendTelegramDailyApprovedSummary(db, runAtTomorrow0500, KEY);
    expect(advRes).toEqual({ success: true, sent: true, count: 1 });
    expect(tgCalls).toHaveLength(1);
    expect(tgCalls[0].body.text).toContain('เข้าจัดเตรียมล่วงหน้าวันนี้');
    expect(tgCalls[0].body.text).toContain('จัดเตรียมล่วงหน้าข้ามวัน');
    expect(tgCalls[0].body.text).toContain('17:00 น.');

    // 3. 15 approved bookings -> splits into multiple messages (< 4096 chars each), numbered (1/N)..(N/N), reply_markup only on last
    tgCalls.length = 0;
    const manyRows = Array.from({ length: 15 }, (_, i) => ({
      id: `id-${i}`,
      booking_code: `BK-MANY-${String(i + 1).padStart(3, '0')}`,
      room_id: 'floor2',
      activity_name: `กิจกรรมทดสอบการแบ่งข้อความลำดับที่ ${i + 1} เพื่อเช็กขนาดเกินลิมิต Telegram`,
      organization_name: 'หน่วยงานทดสอบความยาวข้อความแจ้งเตือนประจำวัน',
      coordinator_name: 'นางสาวทดสอบ ระบบ',
      coordinator_phone: '0812345678',
      attendees_count: 20,
      staff_count: 5,
      starts_at: tomorrowNine + i * 600,
      ends_at: tomorrowNine + i * 600 + 3600,
      setup_starts_at: null,
      day_index: 1,
      days_total: 1,
    }));
    const [clipped] = buildDailyApprovedSummaryMessages('วันนี้', [
      { ...manyRows[0], equipment_needed: 'ก'.repeat(200), group_due: 0, payment_status: 'unpaid' },
    ]);
    expect(clipped).toContain(`🎤 โสต: ${'ก'.repeat(100)}… ดูต่อในปฏิทิน`);
    expect(clipped).not.toContain('💰');
    // The kitchen needs the whole menu in the chat: the food line is never clipped
    const [fullMenu] = buildDailyApprovedSummaryMessages('วันนี้', [
      { ...manyRows[0], items: [{ item_code: 'boxed', item_name: 'ข'.repeat(200), quantity: 5 }] },
    ]);
    expect(fullMenu).toContain(`${'ข'.repeat(200)} (5 ชุด)`);

    const chunks = buildDailyApprovedSummaryMessages('วันเสาร์ที่ 19 ธันวาคม 2569', manyRows, { pendingCount: 2 });
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((c, idx) => {
      expect(c.length).toBeLessThan(4096);
      expect(c).toContain(`(${idx + 1}/${chunks.length})`);
    });
    expect(chunks[chunks.length - 1]).toContain('ค้างอนุมัติวันนี้ <b>2</b> รายการ');

    // Insert 15 approved rows for day+3 and send end-to-end
    const day3Nine = tomorrowNine + 3 * DAY;
    const runAtDay3_0500 = new Date((day3Nine - 4 * H) * 1000);
    for (let i = 0; i < 15; i++) {
      await db
        .prepare(
          `INSERT INTO bookings (
            id, request_key, booking_code, room_id, activity_name, organization_name,
            coordinator_name, coordinator_phone, coordinator_email, meeting_type, table_layout,
            attendees_count, staff_count, starts_at, ends_at, status,
            total_price_thb, deposit_thb, booking_group_id, day_index, days_total, created_at, updated_at
          ) VALUES (?, ?, ?, 'floor2', ?, 'หน่วยงานทดสอบความยาวข้อความแจ้งเตือนประจำวัน',
            'นางสาวทดสอบ ระบบ', '0812345678', 'test@example.com', 'internal', 'theater',
            20, 5, ?, ?, 'approved', 0, 0, NULL, 1, 1, ?, ?)`
        )
        .bind(
          `many-${i}`,
          `rk-many-${i}`,
          `BK-DAY3-${String(i + 1).padStart(3, '0')}`,
          `ประชุมยาวทดสอบแบ่งชุดที่ ${i + 1} ประจำเดือนธันวาคม`,
          day3Nine + i * 600,
          day3Nine + i * 600 + 1800,
          day3Nine - 1000,
          day3Nine - 1000
        )
        .run();
    }
    const manyRes = await sendTelegramDailyApprovedSummary(db, runAtDay3_0500, KEY);
    expect(manyRes).toEqual({ success: true, sent: true, count: 15 });
    expect(tgCalls.length).toBeGreaterThan(1);
    for (let i = 0; i < tgCalls.length; i++) {
      expect(tgCalls[i].body.text.length).toBeLessThan(4096);
      expect(tgCalls[i].body.text).toContain(`(${i + 1}/${tgCalls.length})`);
      if (i < tgCalls.length - 1) {
        expect(tgCalls[i].body.reply_markup).toBeUndefined();
      } else {
        expect(tgCalls[i].body.reply_markup).toBeDefined();
      }
    }
  });

  it('31.3d: a later day of a multi-day booking shows the payment status stored on day 1', async () => {
    const KEY = '0123456789abcdef0123456789abcdef';
    const tgCalls: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      tgCalls.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
    }));
    await saveTelegramConfig(db, '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11', '-100999888', 'bot', KEY);
    const day = (offset: number) => createBookingAtomic(db, payload({
      room_id: 'floor2', activity_name: 'อบรมสองวัน', starts_at: tomorrowNine + offset * DAY, ends_at: tomorrowNine + offset * DAY + 3 * H,
    }));
    const { booking: lead } = await day(0);
    const { booking: second } = await day(1);
    await db.prepare(`UPDATE bookings SET status = 'approved', booking_group_id = ?, days_total = 2 WHERE id IN (?, ?)`).bind(lead.id, lead.id, second.id).run();
    await db.prepare(`UPDATE bookings SET day_index = 2 WHERE id = ?`).bind(second.id).run();
    await db.prepare(`UPDATE bookings SET payment_status = 'verified', deposit_thb = 5000 WHERE id = ?`).bind(lead.id).run();

    await sendTelegramDailyApprovedSummary(db, new Date((tomorrowNine + DAY - 4 * H) * 1000), KEY);
    expect(tgCalls[0].text).toContain('(วันที่ 2/2)');
    expect(tgCalls[0].text).not.toContain('💰');
  });

  it('31.3c: daily summary shows ops details & deep links for today, omits optional empties, hides catering on advance setup', async () => {
    const KEY = '0123456789abcdef0123456789abcdef';
    process.env.TELEGRAM_ENCRYPTION_KEY = KEY;
    const tgCalls: any[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        tgCalls.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
        return new Response(JSON.stringify({ ok: true, result: { message_id: tgCalls.length } }), { status: 200 });
      })
    );
    await saveTelegramConfig(db, '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11', '-100999888', 'bot', KEY);

    const runAtTomorrow0500 = new Date((tomorrowNine - 4 * H) * 1000);

    // 1. Today's approved booking with full ops details + items
    const { booking: fullB } = await createBookingAtomic(
      db,
      payload({
        room_id: 'floor2',
        table_layout: 'theater',
        activity_name: 'ประชุมพร้อมข้อมูลครบ',
        starts_at: tomorrowNine,
        ends_at: tomorrowNine + 4 * H,
        equipment_needed: JSON.stringify({ items: ['ไมค์ลอย', 'โปรเจคเตอร์'] }),
        extra_details: {
          online_meeting: { platform: 'zoom', url: 'https://zoom.us/j/123456789' },
          snack_times: { morning: '10:00' },
          diet: { halal: 2, allergy: 1, allergy_note: 'แพ้ถั่ว' },
        },
      })
    );
    await db
      .prepare(
        `INSERT INTO booking_items (id, booking_id, item_code, item_name, quantity, unit_price, subtotal)
         VALUES (?, ?, 'SNACK_AM', 'อาหารว่างรอบเช้า', 22, 50, 1100)`
      )
      .bind('item-full-1', fullB.id)
      .run();

    // 2. Today's approved booking without optional equipment / catering / snack / diet / online link
    const { booking: minimalB } = await createBookingAtomic(
      db,
      payload({
        room_id: 'hybridLearning',
        table_layout: 'boardroom',
        activity_name: 'ประชุมแบบเรียบง่าย',
        starts_at: tomorrowNine + 5 * H,
        ends_at: tomorrowNine + 7 * H,
      })
    );

    // 3. Cross-day advance setup booking that also has catering/snack/diet (must NOT show food lines today)
    const { booking: advB } = await createBookingAtomic(
      db,
      payload({
        room_id: 'floor7',
        table_layout: 'classroom',
        activity_name: 'งานพรุ่งนี้เตรียมห้องวันนี้',
        starts_at: tomorrowNine + DAY,
        ends_at: tomorrowNine + DAY + 4 * H,
        setup_starts_at: tomorrowNine + 8 * H,
        equipment_needed: JSON.stringify({ items: ['ระบบเสียง'] }),
        extra_details: {
          snack_times: { afternoon: '14:30' },
          diet: { jay: 3 },
        },
      })
    );
    await db
      .prepare(
        `INSERT INTO booking_items (id, booking_id, item_code, item_name, quantity, unit_price, subtotal)
         VALUES (?, ?, 'LUNCH_ADV', 'อาหารกลางวันวันถัดไป', 50, 150, 7500)`
      )
      .bind('item-adv-1', advB.id)
      .run();

    await db
      .prepare(`UPDATE bookings SET status = 'approved' WHERE id IN (?, ?, ?)`)
      .bind(fullB.id, minimalB.id, advB.id)
      .run();

    const res = await sendTelegramDailyApprovedSummary(db, runAtTomorrow0500, KEY);
    expect(res).toEqual({ success: true, sent: true, count: 3 });
    expect(tgCalls).toHaveLength(1);
    const text = tgCalls[0].body.text as string;

    // Split text into the 3 booking blocks
    const fullStart = text.indexOf('ประชุมพร้อมข้อมูลครบ');
    const minStart = text.indexOf('ประชุมแบบเรียบง่าย');
    const advStart = text.indexOf('เข้าจัดเตรียมล่วงหน้าวันนี้');
    const fullBlock = text.slice(fullStart, minStart);
    const minBlock = text.slice(minStart, advStart);
    const advBlock = text.slice(advStart);

    // Full block assertions
    expect(fullBlock).toContain('🪑 โต๊ะ:');
    expect(fullBlock).not.toContain('💰');
    expect(fullBlock).toContain('🎤 โสต: ไมค์ลอย, โปรเจคเตอร์');
    expect(fullBlock).toContain('💻 ออนไลน์: Zoom – https://zoom.us/j/123456789');
    expect(fullBlock).toContain('🍽️ อาหาร: อาหารว่างรอบเช้า (22 ชุด)');
    expect(fullBlock).toContain('☕ เสิร์ฟ: เช้า 10:00 น.');
    expect(fullBlock).toContain('🥗 พิเศษ: ฮาลาล 2, แพ้อาหาร 1 • แพ้ถั่ว');
    expect(fullBlock).toContain(`<a href="https://meeting-room-booking-system.chookait-tom.workers.dev/calendar?date=${new Date((tomorrowNine + 7 * H) * 1000).toISOString().slice(0, 10)}&amp;code=${fullB.booking_code}&amp;open=1">${fullB.booking_code} ดูในปฏิทิน</a>`);

    // Minimal block omits empty optional lines
    expect(minBlock).toContain('🪑 โต๊ะ:');
    expect(minBlock).not.toContain('🎤 โสต:');
    expect(minBlock).not.toContain('💻 ออนไลน์:');
    expect(minBlock).not.toContain('🍽️ อาหาร:');
    expect(minBlock).not.toContain('☕ เสิร์ฟ:');
    expect(minBlock).not.toContain('🥗 พิเศษ:');
    expect(minBlock).toContain(`code=${minimalB.booking_code}&amp;open=1`);

    // Advance setup shows layout + equipment + deep link, omits catering/snack/diet
    expect(advBlock).toContain('🪑 โต๊ะ:');
    expect(advBlock).toContain('🎤 โสต: ระบบเสียง');
    expect(advBlock).toContain(`code=${advB.booking_code}&amp;open=1`);
    expect(advBlock).not.toContain('🍽️ อาหาร:');
    expect(advBlock).not.toContain('อาหารกลางวันวันถัดไป');
    expect(advBlock).not.toContain('☕ เสิร์ฟ:');
    expect(advBlock).not.toContain('🥗 พิเศษ:');
  });

  it('31.4 Item 4: internal bookings notify LINE, Telegram and Email like external ones', async () => {
    const KEY = '0123456789abcdef0123456789abcdef';
    process.env.TELEGRAM_ENCRYPTION_KEY = KEY;
    process.env.LINE_CHANNEL_ACCESS_TOKEN = 'line-token';
    process.env.LINE_GROUP_ID = 'Cgroup123';
    process.env.GAS_BRIDGE_URL = 'https://script.google.com/macros/s/fake/exec';
    process.env.GAS_BRIDGE_SECRET = 'gas-secret';

    const fetchTargets: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        fetchTargets.push(String(url));
        return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
      })
    );

    await saveTelegramConfig(db, '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11', '-100999888', 'bot', KEY);

    // A) Free internal (0 room fee, 0 food) -> skip LINE + Telegram, still send GAS email
    const { booking: freeInternal } = await createBookingAtomic(
      db,
      payload({ room_id: 'hybridLearning', table_layout: 'boardroom', meeting_type: 'internal', items: [] })
    );
    fetchTargets.length = 0;
    const resFree = await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${freeInternal.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: freeInternal.id }) }
    );
    expect(resFree.status).toBe(200);
    const jsonFree = (await resFree.json()) as any;
    expect(jsonFree.line_notification).toMatchObject({ success: true });
    await flushLineQueue(db, { token: process.env.LINE_CHANNEL_ACCESS_TOKEN, groupId: process.env.LINE_GROUP_ID }, Math.floor(Date.now() / 1000) + 16 * 60);
    expect(fetchTargets.some((u) => u.includes('api.line.me'))).toBe(true);
    expect(fetchTargets.some((u) => u.includes('api.telegram.org'))).toBe(true);
    expect(fetchTargets.some((u) => u.includes('script.google.com'))).toBe(true);

    // B) Internal with food > 0 -> DOES send LINE + Telegram + Email
    const { booking: foodInternal } = await createBookingAtomic(
      db,
      payload({
        room_id: 'floor2',
        meeting_type: 'internal',
        items: [{ item_code: 'tea1', quantity: 10 }],
      })
    );
    fetchTargets.length = 0;
    const resFood = await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${foodInternal.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: foodInternal.id }) }
    );
    expect(resFood.status).toBe(200);
    await flushLineQueue(db, { token: process.env.LINE_CHANNEL_ACCESS_TOKEN, groupId: process.env.LINE_GROUP_ID }, Math.floor(Date.now() / 1000) + 16 * 60);
    expect(fetchTargets.some((u) => u.includes('api.line.me'))).toBe(true);
    expect(fetchTargets.some((u) => u.includes('api.telegram.org'))).toBe(true);
    expect(fetchTargets.some((u) => u.includes('script.google.com'))).toBe(true);
  });

  it('31.5 Items 5 & 7: > 5 consecutive days allowed and updated 5 room capacities enforced', async () => {
    const { booking: tenDays } = await createBookingAtomic(
      db,
      payload({ room_id: 'floor7', days: 10, attendees_count: 498 })
    );
    expect(tenDays.days_total).toBe(10);
    expect(tenDays.attendees_count).toBe(498);

    // Verify new capacities in catalog and D1
    expect(ROOM_CATALOG.hybridLearning.capacity).toBe(40);
    expect(ROOM_CATALOG.floor2.capacity).toBe(300);
    expect(ROOM_CATALOG.aviation4.capacity).toBe(40);
    expect(ROOM_CATALOG.teak.capacity).toBe(20);
    expect(ROOM_CATALOG.floor7.capacity).toBe(500);

    await expect(
      createBookingAtomic(db, payload({ room_id: 'teak', table_layout: 'boardroom', attendees_count: 19, starts_at: tomorrowNine + 15 * DAY, ends_at: tomorrowNine + 15 * DAY + 3 * H }))
    ).rejects.toThrow(ValidationError);

    const { booking: teakOk } = await createBookingAtomic(
      db,
      payload({ room_id: 'teak', table_layout: 'boardroom', attendees_count: 18, starts_at: tomorrowNine + 15 * DAY, ends_at: tomorrowNine + 15 * DAY + 3 * H })
    );
    expect(teakOk.attendees_count).toBe(18);
  });
});
