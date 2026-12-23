import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { POST as bookingPOST } from '../app/api/bookings/route';
import { PATCH as statusPATCH } from '../app/api/bookings/[id]/status/route';
import { GET as publicLayoutsGET } from '../app/api/layout-images/route';
import {
  GET as adminLayoutsGET,
  POST as adminLayoutsPOST,
  DELETE as adminLayoutsDELETE,
} from '../app/api/admin/layout-images/route';
import { PATCH as adminPaymentPATCH } from '../app/api/admin/bookings/[id]/payment/route';
import {
  GET as emailSettingsGET,
  PATCH as emailSettingsPATCH,
  POST as emailSettingsPOST,
} from '../app/api/admin/email-settings/route';
import {
  POST as emailQrPOST,
  DELETE as emailQrDELETE,
} from '../app/api/admin/email-settings/qr/route';
import { CreateBookingPayload } from '../lib/types';
import { getAdminBookingsPage } from '../lib/admin-bookings';
import { saveTelegramConfig } from '../lib/telegram-service';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

function withCheckDigit(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (13 - i);
  return first12 + String((11 - (sum % 11)) % 10);
}
const TAX_ID = withCheckDigit('010553600031');

const SMALL_BASE64 = Buffer.from('fake-webp-bytes').toString('base64');

describe('Phase 28: GAS Bridge (Drive + 2-stage Email), Layout Upload & Payment Slip Flow', () => {
  let db: D1Database;
  let superadminToken: string;
  let adminToken: string;
  let staffToken: string;
  let gasCalls: any[];

  beforeEach(async () => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
    superadminToken = await createSessionToken({
      adminId: 'super_user',
      username: 'chookait',
      displayName: 'ผู้ดูแลระบบสูงสุด',
      role: 'superadmin',
    });
    adminToken = await createSessionToken({
      adminId: 'admin_user',
      username: 'admin_user',
      displayName: 'ผู้ดูแลระบบ',
      role: 'admin',
    });
    staffToken = await createSessionToken({
      adminId: 'staff_user',
      username: 'staff_user',
      displayName: 'ฝ่ายอาหาร',
      role: 'staff',
    });

    process.env.GAS_BRIDGE_URL = 'https://script.google.com/macros/s/test-bridge/exec';
    process.env.GAS_BRIDGE_SECRET = 'test-secret-123';
    gasCalls = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        gasCalls.push(body);
        if (body.action === 'upload_image') {
          const id = `drive_file_${gasCalls.length}`;
          return new Response(
            JSON.stringify({
              ok: true,
              fileId: id,
              fileUrl: `https://lh3.googleusercontent.com/d/${id}`,
              name: body.filename,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (body.action === 'send_email') {
          return new Response(JSON.stringify({ ok: true, remainingQuota: 99 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: false, error: 'unknown' }), { status: 400 });
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GAS_BRIDGE_URL;
    delete process.env.GAS_BRIDGE_SECRET;
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM;
    delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
    delete process.env.LINE_GROUP_ID;
    delete process.env.TELEGRAM_ENCRYPTION_KEY;
  });

  const bookingPayload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'ประชุมวิชาการ',
    coordinator_name: 'สมชาย ใจดี',
    coordinator_phone: '0891234567',
    coordinator_email: 'booker@example.com',
    organization_name: 'สำนักงานสาธารณสุข',
    accept_terms: true,
    meeting_type: 'seminar',
    attendees_count: 50,
    staff_count: 5,
    table_layout: 'cluster',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [{ item_code: 'lunch_set', quantity: 50 }],
    ...o,
  });

  it('28.1 admin uploads & deletes layout example image (blocking unauth/staff) and public GET exposes it', async () => {
    // Unauth (401) and staff (403) cannot access admin layout images
    expect((await adminLayoutsGET(new NextRequest('http://localhost:3000/api/admin/layout-images'))).status).toBe(401);
    expect(
      (
        await adminLayoutsGET(
          new NextRequest('http://localhost:3000/api/admin/layout-images', {
            headers: { cookie: `admin_session=${staffToken}` },
          })
        )
      ).status
    ).toBe(403);

    // Admin uploads cluster layout image to Drive layouts/
    const upRes = await adminLayoutsPOST(
      new NextRequest('http://localhost:3000/api/admin/layout-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({
          layout: 'cluster',
          filename: 'cluster.webp',
          mimeType: 'image/webp',
          base64: SMALL_BASE64,
        }),
      })
    );
    expect(upRes.status).toBe(200);
    const upData = (await upRes.json()) as any;
    expect(upData.images.cluster.file_url).toContain('https://lh3.googleusercontent.com/d/');
    expect(gasCalls[0].action).toBe('upload_image');
    expect(gasCalls[0].folder).toBe('layouts');
    expect(gasCalls[0].secret).toBe('test-secret-123');

    // Public GET returns uploaded thumbnail URL
    const pubRes = await publicLayoutsGET();
    expect(pubRes.status).toBe(200);
    const pubData = (await pubRes.json()) as any;
    expect(pubData.images.cluster.file_url).toBe(upData.images.cluster.file_url);

    // Admin uploads hollow_square layout image (6th layout)
    const hsRes = await adminLayoutsPOST(
      new NextRequest('http://localhost:3000/api/admin/layout-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({
          layout: 'hollow_square',
          filename: 'hollow.webp',
          mimeType: 'image/webp',
          base64: SMALL_BASE64,
        }),
      })
    );
    expect(hsRes.status).toBe(200);
    const hsData = (await hsRes.json()) as any;
    expect(hsData.images.hollow_square.file_url).toContain('https://lh3.googleusercontent.com/d/');

    // Rejects invalid MIME
    const badMime = await adminLayoutsPOST(
      new NextRequest('http://localhost:3000/api/admin/layout-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({
          layout: 'theater',
          filename: 'doc.pdf',
          mimeType: 'application/pdf',
          base64: SMALL_BASE64,
        }),
      })
    );
    expect(badMime.status).toBe(400);

    // Admin can delete layout image
    const delRes = await adminLayoutsDELETE(
      new NextRequest('http://localhost:3000/api/admin/layout-images', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ layout: 'cluster' }),
      })
    );
    expect(delRes.status).toBe(200);
    const delData = (await delRes.json()) as any;
    expect(delData.images.cluster).toBeUndefined();

    // Booking triggers Round 1 email
    const bookRes = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingPayload()),
      })
    );
    expect(bookRes.status).toBe(200);
    const bookData = (await bookRes.json()) as any;

    const emailCall = gasCalls.find((c) => c.action === 'send_email');
    expect(emailCall).toBeTruthy();
    expect(emailCall.to).toBe('booker@example.com');
    expect(emailCall.subject).toContain(bookData.booking.booking_code);
    const expectedStatusPath = `/status?code=${encodeURIComponent(bookData.booking.booking_code)}`;
    expect(emailCall.htmlBody).toContain(expectedStatusPath);
    expect(emailCall.textBody).toContain(expectedStatusPath);
  });

  it('28.4 email-settings route enforces superadmin role and persists bank info + sample emails', async () => {
    expect((await emailSettingsGET(new NextRequest('http://localhost:3000/api/admin/email-settings'))).status).toBe(401);
    for (const token of [staffToken, adminToken]) {
      expect(
        (
          await emailSettingsGET(
            new NextRequest('http://localhost:3000/api/admin/email-settings', {
              headers: { cookie: `admin_session=${token}` },
            })
          )
        ).status
      ).toBe(403);
      expect(
        (
          await emailSettingsPATCH(
            new NextRequest('http://localhost:3000/api/admin/email-settings', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', cookie: `admin_session=${token}` },
              body: JSON.stringify({ email_notify_enabled: false }),
            })
          )
        ).status
      ).toBe(403);
      expect(
        (
          await emailSettingsPOST(
            new NextRequest('http://localhost:3000/api/admin/email-settings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', cookie: `admin_session=${token}` },
              body: JSON.stringify({ to: 'admin@example.com' }),
            })
          )
        ).status
      ).toBe(403);
    }

    const patchRes = await emailSettingsPATCH(
      new NextRequest('http://localhost:3000/api/admin/email-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${superadminToken}` },
        body: JSON.stringify({
          email_notify_enabled: true,
          bank_info: {
            bank_name: 'ธนาคารกรุงไทย',
            account_name: 'ม.สวนดุสิต ลำปาง',
            account_number: '503-0-12345-6',
            note: 'โอนภายใน 3 วัน',
          },
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patchData = (await patchRes.json()) as any;
    expect(patchData.bank_info.account_number).toBe('503-0-12345-6');

    const testRes = await emailSettingsPOST(
      new NextRequest('http://localhost:3000/api/admin/email-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${superadminToken}` },
        body: JSON.stringify({ to: 'admin@example.com' }),
      })
    );
    expect(testRes.status).toBe(200);
    expect(gasCalls.some((c) => c.action === 'send_email' && c.to === 'admin@example.com')).toBe(true);
  });

  it('28.4b send button sends the one booking email without touching bookings', async () => {
    // Works even with automatic email off
    await db.prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('email_notify_enabled', '0', 0)").run();
    const res = await emailSettingsPOST(
      new NextRequest('http://localhost:3000/api/admin/email-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${superadminToken}` },
        body: JSON.stringify({ to: 'sample@example.com' }),
      })
    );
    expect(res.status).toBe(200);
    const mails = gasCalls.filter((c) => c.action === 'send_email');
    expect(mails.map((m) => m.to)).toEqual(Array(1).fill('sample@example.com'));
    expect(mails.every((m) => m.subject.startsWith('[ทดสอบ] '))).toBe(true);

    const [received] = mails.map((m) => `${m.textBody}\n${m.htmlBody}`);
    expect(received).toContain('อาหารกลางวัน: ทั้งหมด (55 คน), อาหารว่าง: เฉพาะผู้จัดงาน (5 คน)');
    for (const text of [
      'ข้อมูลออกใบเสร็จรับเงิน', 'สำนักงานใหญ่', 'โครงการตัวอย่าง', 'เข้าจัดเตรียม/ซ้อม', 'ประชุมออนไลน์: Zoom',
      'อาหารพิเศษ/แพ้อาหาร: ฮาลาล 3', 'เวลาเสิร์ฟอาหารว่าง: เช้า 10:30', 'อุปกรณ์: โปรเจกเตอร์', 'หมายเหตุ: ขอไมค์ไร้สาย',
      'การอบรม/สัมมนาวิชาการ', 'แบบโต๊ะประชุมยาว/วงรี (Boardroom)',
    ]) expect(received).toContain(text);
    for (const text of ['นาถลดา ศรียะพันธ์', '085-032-8101']) expect(received).toContain(text);
    expect(received).not.toContain('ช่องทางชำระเงิน');

    const row = await db.prepare('SELECT COUNT(*) AS n FROM bookings').first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it('28.5 uses Resend API when RESEND_API_KEY is configured and reports provider=resend', async () => {
    delete process.env.GAS_BRIDGE_URL;
    delete process.env.GAS_BRIDGE_SECRET;
    process.env.RESEND_API_KEY = 're_test_12345';
    process.env.RESEND_FROM = 'Booking <booking@example.com>';

    const resendCalls: Array<{ url: string; auth: string | null; body: any }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        resendCalls.push({
          url: String(url),
          auth: headers.get('Authorization'),
          body: init?.body ? JSON.parse(String(init.body)) : {},
        });
        return new Response(JSON.stringify({ id: 'email_resend_1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );

    const getRes = await emailSettingsGET(
      new NextRequest('http://localhost:3000/api/admin/email-settings', {
        headers: { cookie: `admin_session=${superadminToken}` },
      })
    );
    const getData = (await getRes.json()) as any;
    expect(getData.configured).toBe(true);
    expect(getData.provider).toBe('resend');
    expect(getData.drive_configured).toBe(false);

    const bookRes = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingPayload()),
      })
    );
    expect(bookRes.status).toBe(200);
    expect(resendCalls).toHaveLength(1);
    expect(resendCalls[0].url).toBe('https://api.resend.com/emails');
    expect(resendCalls[0].auth).toBe('Bearer re_test_12345');
    expect(resendCalls[0].body.from).toBe('Booking <booking@example.com>');
    expect(resendCalls[0].body.to).toEqual(['booker@example.com']);
  });

  it('28.7 Round 1 email includes full Step 5 summary (project, phone, setup, seats, equipment, online, diet, snacks, cost breakdown, itemized table, invoice)', async () => {
    const res = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          bookingPayload({
            room_id: 'floor7',
            project_name: 'โครงการพัฒนาบุคลากร 2569',
            meeting_type: 'seminar',
            vvip_seats: 2,
            vip_seats: 6,
            setup_starts_at: nine - 2 * H,
            equipment_needed: JSON.stringify({
              items: ['โปรเจ็คเตอร์', 'Wi-Fi (15 บัญชี)'],
              other: 'ปลั๊กพ่วง 2 ชุด',
              notes: 'เตรียมไมค์ลอย 2 ตัว',
            }),
            extra_details: {
              diet: { halal: 5, vegetarian: 2, allergy: 1, allergy_note: 'แพ้ถั่วลิสง' },
              snack_times: { morning: '10:00', afternoon: '14:30' },
              online_meeting: { platform: 'zoom', url: 'https://zoom.us/j/123456789' },
            },
            items: [
              { item_code: 'lunch_set', quantity: 50 },
              { item_code: 'tea1', quantity: 55 },
            ],
            invoice: {
              name: 'บริษัท ตัวอย่าง จำกัด',
              address: '99 ถ.พหลโยธิน ลำปาง',
              tax_id: TAX_ID,
              branch: 'สำนักงานใหญ่',
            },
          })
        ),
      })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    const emailCall = gasCalls.find((c) => c.action === 'send_email');
    expect(emailCall).toBeTruthy();

    for (const expected of [
      'โครงการพัฒนาบุคลากร 2569',
      '0891234567',
      '07:00 น.',
      'VVIP: 2 | VIP: 6',
      'Wi-Fi (15 บัญชี)',
      'ปลั๊กพ่วง 2 ชุด',
      'เตรียมไมค์ลอย 2 ตัว',
      'https://zoom.us/j/123456789',
      'ฮาลาล 5',
      'แพ้ถั่วลิสง',
      'เช้า 10:00, บ่าย 14:30 น.',
      'อาหารปกติ 42 + อาหารพิเศษ/แพ้อาหาร 8 = รวม 50 คน',
      'ค่าบำรุงสถานที่/ค่าห้อง',
      'ค่าอาหารและเครื่องดื่ม',
      'เงินมัดจำการจองห้อง',
      'บริษัท ตัวอย่าง จำกัด',
      TAX_ID,
      `/status?code=${encodeURIComponent(data.booking.booking_code)}`,
    ]) {
      expect(emailCall.htmlBody).toContain(expected);
      expect(emailCall.textBody).toContain(expected);
    }
    expect(emailCall.htmlBody).toContain('<th');
    expect(emailCall.htmlBody).toContain('ราคา/หน่วย');
  });
});
