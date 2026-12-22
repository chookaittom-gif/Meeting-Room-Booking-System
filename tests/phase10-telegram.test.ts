import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { GET, PUT, PATCH, POST, DELETE } from '../app/api/admin/telegram/route';
import { POST as createBookingPOST } from '../app/api/bookings/route';
import { PATCH as statusPATCH } from '../app/api/bookings/[id]/status/route';
import { PATCH as meetingTypePATCH } from '../app/api/bookings/[id]/meeting-type/route';
import { encryptToken, decryptToken, pendingText, approvedText, pendingKeyboard, approvedKeyboard, fitTelegramLimit } from '../lib/telegram-service';
import { CreateBookingPayload } from '../lib/types';
import { saveRoomFeeOverrides } from '../lib/room-fees';

const TOKEN = '123456789:' + 'A'.repeat(35);
const CHAT = '-1001234567890';
const KEY = 'unit-test-key';

describe('Phase 10: Telegram notification settings and messages', () => {
  let db: D1Database;
  let calls: { url: string; body: any }[];
  let tg: { me: [number, any]; send: [number, any] };
  let superToken: string;
  let adminToken: string;

  beforeEach(async () => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
    process.env.TELEGRAM_ENCRYPTION_KEY = KEY;
    calls = [];
    tg = { me: [200, { ok: true, result: { username: 'meeting_bot' } }], send: [200, { ok: true, result: {} }] };
    vi.stubGlobal('fetch', vi.fn(async (url: any, init: any) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : {} });
      const [status, body] = String(url).endsWith('/getMe') ? tg.me : tg.send;
      return new Response(JSON.stringify(body), { status });
    }));
    superToken = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'ชูเกียรติ', role: 'superadmin' });
    adminToken = await createSessionToken({ adminId: 'a2', username: 'pathaithep', displayName: 'ไผทเทพ', role: 'admin' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.TELEGRAM_ENCRYPTION_KEY;
  });

  const req = (method: string, token?: string, body?: any, json = true) =>
    new NextRequest('http://localhost:3000/api/admin/telegram', {
      method,
      headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { cookie: `admin_session=${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const save = () => PUT(req('PUT', superToken, { token: TOKEN, chat_id: CHAT }));
  const status = async () => ((await (await GET(req('GET', superToken))).json()) as any).telegram;

  const booking = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => {
    const t = new Date();
    t.setUTCDate(t.getUTCDate() + 1);
    t.setUTCHours(2, 0, 0, 0);
    const s = Math.floor(t.getTime() / 1000);
    return {
      request_key: crypto.randomUUID(), room_id: 'floor2', activity_name: 'อบรม',
      coordinator_name: 'สุดา', organization_name: 'หน่วยงานทดสอบ', accept_terms: true, coordinator_phone: '0891234567', coordinator_email: 'suda@example.com', meeting_type: 'seminar', attendees_count: 60,
      staff_count: 5, table_layout: 'classroom', vvip_seats: 0, vip_seats: 0,
      equipment_needed: JSON.stringify({ items: ['โปรเจ็คเตอร์'], other: 'ขาตั้งป้าย', notes: 'ทดสอบเสียงก่อน' }),
      starts_at: s, ends_at: s + 3 * 3600, items: [], ...o,
    };
  };
  const postBooking = () =>
    createBookingPOST(new NextRequest('http://localhost:3000/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(booking()) }));

  it('10.1 token encryption round-trips and fails with the wrong key', async () => {
    const blob = await encryptToken(TOKEN, KEY);
    expect(blob).not.toContain(TOKEN);
    expect(await decryptToken(blob, KEY)).toBe(TOKEN);
    expect(await decryptToken(blob, 'other-key')).toBeNull();
  });

  it('10.2 admin routes need a session, and only a superadmin may access or mutate', async () => {
    expect((await GET(req('GET'))).status).toBe(401);
    expect((await GET(req('GET', adminToken))).status).toBe(403);
    expect((await PATCH(req('PATCH', adminToken, { enabled: false }))).status).toBe(403);
    expect((await POST(req('POST', adminToken, {}))).status).toBe(403);
    expect((await PUT(req('PUT', adminToken, { token: TOKEN, chat_id: CHAT }))).status).toBe(403);
    expect((await DELETE(req('DELETE', adminToken, {}))).status).toBe(403);
    expect((await PUT(req('PUT', superToken, { token: TOKEN, chat_id: CHAT }, false))).status).toBe(415);
  });

  it('10.3 saving verifies with Telegram, stores the token encrypted and never returns it', async () => {
    const res = await save();
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.url.split('/').pop())).toEqual(['getMe', 'sendMessage']);
    expect(calls[1].body.chat_id).toBe(CHAT);

    const s = await status();
    expect(s).toMatchObject({ configured: true, enabled: true, bot_username: 'meeting_bot', token_last4: TOKEN.slice(-4), chat_id: CHAT, can_edit: true, decrypt_failed: false });
    const stored = await db.prepare("SELECT value FROM system_settings WHERE key = 'telegram_token_enc'").first<{ value: string }>();
    expect(stored!.value).not.toContain(TOKEN);
    expect(JSON.stringify(s)).not.toContain(TOKEN);
  });

  it('10.4 invalid input or a Telegram failure stores nothing', async () => {
    expect((await PUT(req('PUT', superToken, { token: 'bad', chat_id: CHAT }))).status).toBe(400);
    expect((await PUT(req('PUT', superToken, { token: TOKEN, chat_id: 'abc' }))).status).toBe(400);

    tg.me = [401, { ok: false, description: 'Unauthorized' }];
    const res = await save();
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toBe('Bot Token ไม่ถูกต้อง');
    expect((await status()).configured).toBe(false);
  });

  it('10.5 without the encryption key it fails closed', async () => {
    delete process.env.TELEGRAM_ENCRYPTION_KEY;
    const res = await save();
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).code).toBe('KEY_MISSING');
    expect((await status()).key_available).toBe(false);
    expect((await status()).configured).toBe(false);
  });

  it('10.6 a new booking sends the pending message; switching off stops it', async () => {
    await save();
    calls.length = 0;
    expect((await postBooking()).status).toBe(200);
    const sent = calls.filter((c) => c.url.endsWith('/sendMessage'));
    expect(sent).toHaveLength(1);
    expect(sent[0].body.chat_id).toBe(CHAT);
    expect(sent[0].body.text).toContain('คำขอจองห้องประชุมใหม่');

    expect((await PATCH(req('PATCH', superToken, { enabled: false }))).status).toBe(200);
    calls.length = 0;
    await postBooking();
    expect(calls).toHaveLength(0);
  });

  it('10.7 a Telegram outage never blocks the booking', async () => {
    await save();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down https://api.telegram.org/bot' + TOKEN); }));
    expect((await postBooking()).status).toBe(200);
  });

  it('10.8 test ping works for superadmin once configured; delete wipes the settings', async () => {
    expect((await POST(req('POST', superToken, {}))).status).toBe(400); // not configured yet
    await save();
    calls.length = 0;
    expect((await POST(req('POST', adminToken, {}))).status).toBe(403);
    expect((await POST(req('POST', superToken, {}))).status).toBe(200);
    expect(calls[0].body.text).toContain('ทดสอบการเชื่อมต่อ Telegram สำเร็จ');
    expect((await DELETE(req('DELETE', superToken, {}))).status).toBe(200);
    expect((await status()).configured).toBe(false);
  });

  it('10.9 message formats: pending is concise with equipment + admin link, approved adds catering + deep link', () => {
    const b: any = { ...booking(), id: 'x', booking_code: 'BK-202611-A1B2', status: 'pending', total_price_thb: 0,
      project_name: 'โครงการตัวอย่าง', vvip_seats: 2, vip_seats: 4, coordinator_line_id: 'suda.line',
      items: [{ item_code: 'lunch_set', item_name: 'อาหารกลางวัน', quantity: 60, subtotal: 9000 }] };
    const p = pendingText(b);
    expect(p).toContain('🟠 <b>PENDING · คำขอจองห้องประชุมใหม่ (รออนุมัติ)</b>');
    expect(p).toContain('รหัสการจอง: BK-202611-A1B2');
    expect(p).toContain('👥 จำนวนคน: รวม 65 คน');
    expect(p).toContain('💰 ค่าบริการรวม:');
    expect(p).toContain('ผังห้อง:');
    expect(p).toContain('อุปกรณ์: โปรเจ็คเตอร์ | อื่นๆ: ขาตั้งป้าย');
    expect(p).toContain('089-123-4567');
    expect(p).not.toContain('หมายเหตุ:');
    expect(p).not.toContain('โครงการ:');
    expect(p).not.toContain('VVIP');
    expect(p).not.toContain('อาหาร/เครื่องดื่ม:');
    expect(p).not.toContain('| LINE:');
    expect(p).not.toContain('/admin'); // link now lives in the inline button
    const pk = pendingKeyboard('BK-202611-A1B2', '2026-11-15').inline_keyboard;
    expect(pk).toHaveLength(2);
    expect(pk[0][0].url.endsWith('/admin?code=BK-202611-A1B2')).toBe(true);
    expect(pk[1][0].url.endsWith('/calendar?date=2026-11-15&code=BK-202611-A1B2&open=1')).toBe(true);
    const ak = approvedKeyboard('BK-202611-A1B2', '2026-11-15').inline_keyboard;
    expect(ak).toHaveLength(2);
    expect(ak[0][0].url.endsWith('/calendar?date=2026-11-15&code=BK-202611-A1B2&open=1')).toBe(true);
    expect(ak[1][0].url.endsWith('/admin?code=BK-202611-A1B2')).toBe(true);
    const dk = approvedKeyboard(undefined, '2026-11-15').inline_keyboard;
    expect(dk).toHaveLength(1);
    expect(dk[0][0].text).toBe('📅 ดูปฏิทินวันนี้');
    expect(dk[0][0].url.endsWith('/calendar?date=2026-11-15')).toBe(true);
    expect(p).toContain('<blockquote expandable>');
    const evil = pendingText({ ...b, activity_name: 'A <b>&</b> B' });
    expect(evil).toContain('A &lt;b&gt;&amp;&lt;/b&gt; B');

    const a = approvedText(b);
    expect(a).toContain('🟣 <b>APPROVED · อนุมัติการจองห้องประชุมแล้ว</b>');
    expect(a).toContain('👥 จำนวนคน: รวม 65 คน');
    expect(a).toContain('ผังห้อง:');
    expect(a).toContain('อุปกรณ์: โปรเจ็คเตอร์ | อื่นๆ: ขาตั้งป้าย');
    expect(a).toContain('อาหาร/เครื่องดื่ม: อาหารกลางวัน (60 ชุด)');
    expect(a).not.toContain('หมายเหตุ:');
    expect(a).not.toContain('โครงการ:');
    expect(a).not.toContain('VVIP');
    expect(a).not.toContain('| LINE:');
  });

  it('10.9b 30-day distinct long menus stay within Telegram 4096-char limit with balanced HTML', () => {
    const dayMenus = Array.from({ length: 30 }, (_, i) => ({
      day_index: i + 1,
      total_price_thb: 1000 * (i + 1),
      items: [
        { item_code: `m${i}`, item_name: `ชุดอาหารกลางวันและอาหารว่างพิเศษประจำวันที่ ${i + 1} `.repeat(2), quantity: 100 + i, subtotal: 1000 },
        { item_code: `d${i}`, item_name: `เครื่องดื่มสมุนไพรพร้อมน้ำดื่มบรรจุขวดประจำวันที่ ${i + 1} `, quantity: 100 + i, subtotal: 500 },
      ],
    }));
    const longBooking: any = {
      ...booking(),
      id: 'long30',
      booking_code: 'BK-202612-LONG',
      status: 'pending',
      days_total: 30,
      day_index: 1,
      day_menus: dayMenus,
      group_food_total_thb: dayMenus.reduce((s, m) => s + m.total_price_thb, 0),
      items: dayMenus[0].items,
      equipment_needed: JSON.stringify({ items: Array(40).fill('ไมโครโฟนไร้สายพร้อมขาตั้ง'), other: 'ก'.repeat(900), notes: 'ข'.repeat(900) }),
    };

    const p = pendingText(longBooking);
    const a = approvedText({ ...longBooking, status: 'approved' });
    expect(p.length).toBeLessThanOrEqual(4096);
    expect(a.length).toBeLessThanOrEqual(4096);
    expect(a).toContain('ดูทั้งหมดในระบบ');
    for (const msg of [p, a]) {
      expect((msg.match(/<blockquote expandable>/g) ?? []).length).toBe(1);
      expect((msg.match(/<\/blockquote>/g) ?? []).length).toBe(1);
      expect((msg.match(/<b>/g) ?? []).length).toBe((msg.match(/<\/b>/g) ?? []).length);
    }

    const hardCapped = fitTelegramLimit(`<b>หัวข้อ</b>\n<blockquote expandable>${'ก'.repeat(5000)}</blockquote>`);
    expect(hardCapped.length).toBeLessThanOrEqual(4000);
    expect(hardCapped.endsWith('</blockquote>')).toBe(true);
    expect((hardCapped.match(/<b>/g) ?? []).length).toBe((hardCapped.match(/<\/b>/g) ?? []).length);
  });
  it('10.10 approvedText formats fee for internal meetings concisely', () => {
    const internalFree: any = {
      ...booking(),
      meeting_type: 'internal',
      total_price_thb: 0,
      items: [],
    };
    const a1 = approvedText(internalFree);
    expect(a1).toContain('💰 ค่าบริการรวม: <b>฿0 (สิทธิ์ภายในองค์กร — ยกเว้นค่าห้อง/มัดจำ)</b>');
    expect(a1).not.toContain('🏷️ ประเภท:');

    const internalWithFood: any = {
      ...booking(),
      meeting_type: 'internal',
      total_price_thb: 3600,
      items: [{ item_code: 'snack_set', item_name: 'อาหารว่างเช้า', quantity: 60, subtotal: 3600 }],
    };
    const a2 = approvedText(internalWithFood);
    expect(a2).toContain('💰 ค่าบริการรวม: <b>฿3,600 (เฉพาะค่าอาหาร — ฟรีค่าห้อง)</b>');
    expect(a2).not.toContain('🏷️ ประเภท:');
  });

  const createId = async (o: Partial<CreateBookingPayload> = {}) => {
    const res = await createBookingPOST(new NextRequest('http://localhost:3000/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(booking(o)) }));
    return ((await res.json()) as any).booking.id as string;
  };
  const setStatus = (id: string, from_status: string, to_status: string, reason?: string) =>
    statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status, to_status, reason }),
      }),
      { params: Promise.resolve({ id }) },
    );
  const tgSends = () => calls.filter((c) => c.url.includes('api.telegram.org') && c.url.endsWith('/sendMessage'));

  it('10.11 rejection sends the reason (escaped, capped at 500 chars) and the admin name, without booker contacts', async () => {
    await save();
    const id = await createId();
    calls.length = 0;
    expect((await setStatus(id, 'pending', 'rejected', 'ห้อง <ปิด> ' + 'ก'.repeat(489))).status).toBe(200);
    expect(tgSends()).toHaveLength(1);
    const { text, reply_markup } = tgSends()[0].body;
    expect(text).toContain('REJECTED · ไม่อนุมัติคำขอจอง');
    expect(text).toContain('เหตุผล: ห้อง &lt;ปิด&gt;');
    expect(text.length).toBeLessThan(4096);
    expect(text).toContain('ผู้ดำเนินการ: ไผทเทพ');
    expect(text).toContain('หน่วยงานทดสอบ');
    expect(text).not.toContain('สุดา');
    expect(text.replace(/\D/g, '')).not.toContain('0891234567');
    expect(reply_markup.inline_keyboard).toHaveLength(2);
    expect(reply_markup.inline_keyboard[0][0].url).toMatch(/\/calendar\?date=\d{4}-\d{2}-\d{2}&code=BK-/);
    expect(reply_markup.inline_keyboard[1][0].url).toMatch(/\/admin\?code=BK-/);
  });

  it('10.12 cancelling a pending request and an approved booking are labelled differently, with no reason line', async () => {
    await save();
    const a = await createId();
    calls.length = 0;
    expect((await setStatus(a, 'pending', 'cancelled', 'ยกเลิกคำขอ')).status).toBe(200);
    expect(tgSends()).toHaveLength(1);
    expect(tgSends()[0].body.text).toContain('CANCELLED · ยกเลิกคำขอจอง');
    expect(tgSends()[0].body.text).not.toContain('เหตุผล');

    const b = await createId();
    expect((await setStatus(b, 'pending', 'approved')).status).toBe(200);
    calls.length = 0;
    expect((await setStatus(b, 'approved', 'cancelled', 'ผู้ดูแลยกเลิกหลังการอนุมัติ')).status).toBe(200);
    expect(tgSends()).toHaveLength(1);
    expect(tgSends()[0].body.text).toContain('CANCELLED · ยกเลิกการจองที่อนุมัติแล้ว');

    calls.length = 0; // a refused transition sends nothing
    expect((await setStatus(b, 'approved', 'cancelled')).status).toBe(409);
    expect(tgSends()).toHaveLength(0);
  });

  it('10.13 a Telegram outage never blocks a rejection', async () => {
    await save();
    const id = await createId();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
    expect((await setStatus(id, 'pending', 'rejected', 'เต็ม')).status).toBe(200);
  });

  const setType = (id: string, meeting_type: string) =>
    meetingTypePATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${id}/meeting-type`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ meeting_type }),
      }),
      { params: Promise.resolve({ id }) },
    );

  it('10.14 a meeting type change sends old and new fees, the new total and the admin name, without contacts', async () => {
    await save();
    const id = await createId({ items: [{ item_code: 'lunch_set', quantity: 20 }] });
    calls.length = 0;
    expect((await setType(id, 'wedding')).status).toBe(200);
    expect(tgSends()).toHaveLength(1);
    const { text, reply_markup } = tgSends()[0].body;
    expect(text).toContain('UPDATED · เปลี่ยนประเภทงาน');
    expect(text).toContain('ค่าห้อง/วัน: ฿7,500 → ฿10,000');
    expect(text).toContain('เงินมัดจำ: ฿7,500 → ฿10,000');
    expect(text).toContain('ค่าบริการรวมใหม่: <b>฿13,000 (รวม VAT)</b>');
    expect(text).toContain('ผู้ดำเนินการ: ไผทเทพ');
    expect(text).not.toContain('สุดา');
    expect(text.replace(/\D/g, '')).not.toContain('0891234567');
    expect(reply_markup.inline_keyboard).toHaveLength(2);
    expect(reply_markup.inline_keyboard[0][0].url).toMatch(/\/admin\?code=BK-/);
    expect(reply_markup.inline_keyboard[1][0].url).toMatch(/\/calendar\?date=\d{4}-\d{2}-\d{2}&code=BK-/);

    calls.length = 0; // refused change (same type) sends nothing
    expect((await setType(id, 'wedding')).status).toBe(400);
    expect(tgSends()).toHaveLength(0);
  });

  it('10.15 a Telegram outage never blocks a meeting type change', async () => {
    await save();
    const id = await createId();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
    expect((await setType(id, 'wedding')).status).toBe(200);
  });

  it('10.16 a meeting type change uses overridden room fee catalog for old and new fees', async () => {
    await save();
    await saveRoomFeeOverrides(db, { floor2: { seminar: 18000, wedding: 24000 } });
    const id = await createId({ items: [{ item_code: 'lunch_set', quantity: 20 }] });
    calls.length = 0;
    expect((await setType(id, 'wedding')).status).toBe(200);
    expect(tgSends()).toHaveLength(1);
    const { text } = tgSends()[0].body;
    expect(text).toContain('ค่าห้อง/วัน: ฿9,000 → ฿12,000');
    expect(text).toContain('เงินมัดจำ: ฿9,000 → ฿12,000');
  });
});
