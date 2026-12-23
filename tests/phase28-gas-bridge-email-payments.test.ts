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
import { GET as paymentGET, POST as paymentPOST } from '../app/api/payments/[token]/route';
import { PATCH as adminPaymentPATCH, POST as adminPaymentPOST } from '../app/api/admin/bookings/[id]/payment/route';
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
import { computePaymentDeadline } from '../lib/email-service';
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

  it('28.2 Round 2 email includes /pay link for paid bookings and omits slip link for 0-THB internal bookings', async () => {
    // 1. Paid external booking
    const resPaid = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingPayload()),
      })
    );
    const paidId = ((await resPaid.json()) as any).booking.id;

    // 2. Free internal booking (next day, no food)
    const resFree = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          bookingPayload({
            meeting_type: 'internal',
            starts_at: nine + 86400,
            ends_at: nine + 86400 + 3 * H,
            items: [],
          })
        ),
      })
    );
    const freeId = ((await resFree.json()) as any).booking.id;

    // Configure bank account info before approving paid booking
    const bankSaveRes = await emailSettingsPATCH(
      new NextRequest('http://localhost:3000/api/admin/email-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${superadminToken}` },
        body: JSON.stringify({
          bank_info: {
            bank_name: 'ธนาคารกรุงไทย',
            account_name: 'มหาวิทยาลัยสวนดุสิต',
            account_number: '000-1-23456-7',
          },
        }),
      })
    );
    expect(bankSaveRes.status).toBe(200);

    gasCalls = [];

    // Approve paid booking -> generates payment_token & sends /pay?token=...
    const appPaid = await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${paidId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: paidId }) }
    );
    expect(appPaid.status).toBe(200);
    const paidRow = await db
      .prepare('SELECT payment_token FROM bookings WHERE id = ?')
      .bind(paidId)
      .first<{ payment_token: string }>();
    expect(paidRow?.payment_token).toBeTruthy();

    const paidEmail = gasCalls.find((c) => c.action === 'send_email' && c.htmlBody.includes('/pay?token='));
    expect(paidEmail).toBeTruthy();
    expect(paidEmail.htmlBody).toContain(paidRow!.payment_token);
    expect(paidEmail.htmlBody).toContain('000-1-23456-7');
    expect(paidEmail.htmlBody).toContain('เงื่อนไขการชำระเงิน');
    expect(paidEmail.htmlBody).toContain('กำหนดชำระ:');
    expect(paidEmail.htmlBody).toContain('ครบกำหนดวันที่');
    expect(paidEmail.htmlBody).toContain('อัปโหลดสลิปการโอนเงินในระบบจอง');
    expect(paidEmail.htmlBody).toContain('ทางศูนย์ฯ ขอสงวนสิทธิ์ยกเลิกการจองเพื่อคืนสิทธิ์ให้ผู้อื่น');
    expect(paidEmail.textBody).toContain('ธนาคารกรุงไทย');
    expect(paidEmail.textBody).toContain('000-1-23456-7');
    expect(paidEmail.textBody).toContain(paidRow!.payment_token);
    expect(paidEmail.textBody).toContain('เงื่อนไขการชำระเงิน');
    expect(paidEmail.textBody).toContain('กำหนดชำระ:');
    expect(paidEmail.textBody).toContain('ครบกำหนดวันที่');

    gasCalls = [];
    // Approve free internal booking -> no /pay link
    const appFree = await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${freeId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: freeId }) }
    );
    expect(appFree.status).toBe(200);
    const freeEmail = gasCalls.find((c) => c.action === 'send_email');
    expect(freeEmail).toBeTruthy();
    expect(freeEmail.htmlBody).not.toContain('/pay?token=');
    expect(freeEmail.htmlBody).not.toContain('เงื่อนไขการชำระเงิน');
    expect(freeEmail.textBody).not.toContain('/pay?token=');
    expect(freeEmail.textBody).not.toContain('เงื่อนไขการชำระเงิน');
    expect(freeEmail.textBody).not.toContain('000-1-23456-7');
  });

  it('28.3 payment slip upload, receipt update, and admin verification flow', async () => {
    const createRes = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingPayload()),
      })
    );
    const bookingId = ((await createRes.json()) as any).booking.id;

    await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${bookingId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: bookingId }) }
    );

    const row = await db
      .prepare('SELECT payment_token FROM bookings WHERE id = ?')
      .bind(bookingId)
      .first<{ payment_token: string }>();
    const token = row!.payment_token;

    // GET /api/payments/[token]
    const getRes = await paymentGET(new NextRequest(`http://localhost:3000/api/payments/${token}`), {
      params: Promise.resolve({ token }),
    });
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as any;
    expect(getData.booking.payment_status).toBe('unpaid');

    // Invalid tax ID is rejected
    const badTax = await paymentPOST(
      new NextRequest(`http://localhost:3000/api/payments/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: 'slip.webp',
          mimeType: 'image/webp',
          base64: SMALL_BASE64,
          wants_invoice: true,
          invoice_name: 'บริษัท ทดสอบ จำกัด',
          invoice_address: '123 ถนนทดสอบ',
          invoice_tax_id: '1234567890123',
        }),
      }),
      { params: Promise.resolve({ token }) }
    );
    expect(badTax.status).toBe(400);

    // Valid slip + invoice upload
    const okPay = await paymentPOST(
      new NextRequest(`http://localhost:3000/api/payments/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: 'slip.webp',
          mimeType: 'image/webp',
          base64: SMALL_BASE64,
          payment_note: 'โอนมัดจำเรียบร้อย',
          wants_invoice: true,
          invoice_name: 'บริษัท ทดสอบ จำกัด',
          invoice_address: '123 ถนนทดสอบ',
          invoice_tax_id: TAX_ID,
          invoice_branch: 'สำนักงานใหญ่',
        }),
      }),
      { params: Promise.resolve({ token }) }
    );
    expect(okPay.status).toBe(200);
    const payData = (await okPay.json()) as any;
    expect(payData.payment_status).toBe('submitted');
    expect(payData.payment_slip_url).toContain('https://lh3.googleusercontent.com/d/');

    // Staff cannot verify payment (403)
    const staffVerify = await adminPaymentPATCH(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${bookingId}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${staffToken}` },
        body: JSON.stringify({ payment_status: 'verified' }),
      }),
      { params: Promise.resolve({ id: bookingId }) }
    );
    expect(staffVerify.status).toBe(403);

    // Admin verifies payment (200)
    const adminVerify = await adminPaymentPATCH(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${bookingId}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ payment_status: 'verified' }),
      }),
      { params: Promise.resolve({ id: bookingId }) }
    );
    expect(adminVerify.status).toBe(200);

    // Cannot re-upload slip after verification (409)
    const reUpload = await paymentPOST(
      new NextRequest(`http://localhost:3000/api/payments/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: 'slip2.webp',
          mimeType: 'image/webp',
          base64: SMALL_BASE64,
        }),
      }),
      { params: Promise.resolve({ token }) }
    );
    expect(reUpload.status).toBe(409);
  });

  it('28.3b cash receipt details notify admins once, without tax ID or address', async () => {
    const createRes = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...bookingPayload(), payment_method: 'cash' }),
      })
    );
    const bookingId = ((await createRes.json()) as any).booking.id;
    await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${bookingId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: bookingId }) }
    );
    const row = await db.prepare('SELECT payment_token FROM bookings WHERE id = ?').bind(bookingId).first<{ payment_token: string }>();
    const token = row!.payment_token;

    process.env.LINE_CHANNEL_ACCESS_TOKEN = 'test-token';
    process.env.LINE_GROUP_ID = 'group-123';
    await db.prepare("INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('line_notify_enabled', '1', 0)").run();
    const lineBodies: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('api.line.me')) lineBodies.push(String(init?.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));

    try {
      // The first submit asks for no receipt: it must stay quiet
      for (const wants_invoice of [false, true, true]) {
        const res = await paymentPOST(
          new NextRequest(`http://localhost:3000/api/payments/${token}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              wants_invoice,
              invoice_name: 'บริษัท ทดสอบ จำกัด',
              invoice_address: '123 ถนนทดสอบ',
              invoice_tax_id: TAX_ID,
            }),
          }),
          { params: Promise.resolve({ token }) }
        );
        expect(res.status).toBe(200);
      }
    } finally {
      delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
      delete process.env.LINE_GROUP_ID;
    }
    expect(lineBodies).toHaveLength(1);
    expect(lineBodies[0]).toContain('ข้อมูลใบเสร็จ (ชำระเงินสด)');
    expect(lineBodies[0]).toContain('ช่องทางชำระเงิน: เงินสด');
    expect(lineBodies[0]).not.toContain(TAX_ID);
    expect(lineBodies[0]).not.toContain('123 ถนนทดสอบ');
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

  it('28.4b send button sends the four real booking emails without touching bookings', async () => {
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
    expect(mails.map((m) => m.to)).toEqual(Array(4).fill('sample@example.com'));
    expect(mails.every((m) => m.subject.startsWith('[ทดสอบ] '))).toBe(true);

    const [received, transfer, cash, free] = mails.map((m) => `${m.textBody}\n${m.htmlBody}`);
    expect(received).toContain('อาหารกลางวัน: ทั้งหมด (55 คน), อาหารว่าง: เฉพาะผู้จัดงาน (5 คน)');
    for (const text of [
      'ข้อมูลออกใบเสร็จรับเงิน', 'สำนักงานใหญ่', 'โครงการตัวอย่าง', 'เข้าจัดเตรียม/ซ้อม', 'ประชุมออนไลน์: Zoom',
      'อาหารพิเศษ/แพ้อาหาร: ฮาลาล 3', 'เวลาเสิร์ฟอาหารว่าง: เช้า 10:30', 'อุปกรณ์: โปรเจกเตอร์', 'หมายเหตุ: ขอไมค์ไร้สาย',
      'การอบรม/สัมมนาวิชาการ', 'แบบโต๊ะประชุมยาว/วงรี (Boardroom)', 'ช่องทางชำระเงินที่เลือก: โอนเงิน',
    ]) expect(received).toContain(text);
    expect(transfer).toContain('ช่องทางชำระเงิน: โอนเงิน');
    expect(transfer).toContain('อาหารกลางวัน: เฉพาะผู้เข้าร่วม (50 คน)');
    for (const body of [mails[1].textBody, mails[1].htmlBody]) {
      for (const text of ['บริษัท ตัวอย่าง จำกัด', 'สำนักงานใหญ่', '0000000000000', '123 ถนนตัวอย่าง']) expect(body).toContain(text);
    }
    expect(cash).toContain('ช่องทางชำระเงิน: เงินสด');
    expect(free).not.toContain('ช่องทางชำระเงิน');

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

  it('28.6 admin POST /api/admin/bookings/[id]/payment generates or reuses payment_token for approved paid bookings', async () => {
    delete process.env.GAS_BRIDGE_URL;
    delete process.env.RESEND_API_KEY;

    const paidRes = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingPayload()),
      })
    );
    const paidId = ((await paidRes.json()) as any).booking.id as string;

    const freeRes = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          bookingPayload({
            starts_at: nine + 86400,
            ends_at: nine + 86400 + 3 * H,
            meeting_type: 'internal',
            items: [],
          })
        ),
      })
    );
    const freeId = ((await freeRes.json()) as any).booking.id as string;

    expect(
      (
        await adminPaymentPOST(
          new NextRequest(`http://localhost:3000/api/admin/bookings/${paidId}/payment`, { method: 'POST' }),
          { params: Promise.resolve({ id: paidId }) }
        )
      ).status
    ).toBe(401);

    expect(
      (
        await adminPaymentPOST(
          new NextRequest(`http://localhost:3000/api/admin/bookings/${paidId}/payment`, {
            method: 'POST',
            headers: { cookie: `admin_session=${staffToken}` },
          }),
          { params: Promise.resolve({ id: paidId }) }
        )
      ).status
    ).toBe(403);

    expect(
      (
        await adminPaymentPOST(
          new NextRequest(`http://localhost:3000/api/admin/bookings/${paidId}/payment`, {
            method: 'POST',
            headers: { cookie: `admin_session=${adminToken}` },
          }),
          { params: Promise.resolve({ id: paidId }) }
        )
      ).status
    ).toBe(400);

    await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${paidId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: paidId }) }
    );
    await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${freeId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: freeId }) }
    );

    expect(
      (
        await adminPaymentPOST(
          new NextRequest(`http://localhost:3000/api/admin/bookings/${freeId}/payment`, {
            method: 'POST',
            headers: { cookie: `admin_session=${adminToken}` },
          }),
          { params: Promise.resolve({ id: freeId }) }
        )
      ).status
    ).toBe(400);

    const firstRes = await adminPaymentPOST(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${paidId}/payment`, {
        method: 'POST',
        headers: { cookie: `admin_session=${adminToken}` },
      }),
      { params: Promise.resolve({ id: paidId }) }
    );
    expect(firstRes.status).toBe(200);
    const firstData = (await firstRes.json()) as any;
    expect(firstData.payment_token).toBeTruthy();
    expect(firstData.pay_url).toContain(`/pay?token=${firstData.payment_token}`);

    const secondRes = await adminPaymentPOST(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${paidId}/payment`, {
        method: 'POST',
        headers: { cookie: `admin_session=${adminToken}` },
      }),
      { params: Promise.resolve({ id: paidId }) }
    );
    expect(secondRes.status).toBe(200);
    const secondData = (await secondRes.json()) as any;
    expect(secondData.payment_token).toBe(firstData.payment_token);
  });

  it('28.6 multi-day booking: the payment link opens (lead row points booking_group_id at itself)', async () => {
    delete process.env.GAS_BRIDGE_URL;
    delete process.env.RESEND_API_KEY;

    const res = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingPayload({ days: 3 })),
      })
    );
    const id = ((await res.json()) as any).booking.id as string;
    const admin = { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` };
    await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${id}/status`, {
        method: 'PATCH',
        headers: admin,
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id }) }
    );
    const link = await adminPaymentPOST(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${id}/payment`, { method: 'POST', headers: admin }),
      { params: Promise.resolve({ id }) }
    );
    const token = ((await link.json()) as any).payment_token as string;

    const get = await paymentGET(new NextRequest(`http://localhost:3000/api/payments/${token}`), {
      params: Promise.resolve({ token }),
    });
    expect(get.status).toBe(200);
    expect(((await get.json()) as any).booking.days_total).toBe(3);
  });

  it('28.6 computePaymentDeadline handles normal (+3 working days 23:59), near-event cap, same-day cap, and year rollover in Bangkok timezone', () => {
    const bkkEpoch = (isoBkk: string) => Math.floor(Date.parse(isoBkk) / 1000);
    const bkkMs = (isoBkk: string) => Date.parse(isoBkk);

    expect(
      computePaymentDeadline(bkkEpoch('2026-12-25T09:00:00+07:00'), bkkMs('2026-12-17T10:00:00+07:00'))
    ).toMatchObject({ dateText: '22 ธันวาคม 2569', timeText: '23:59 น.', capped: false });

    expect(
      computePaymentDeadline(bkkEpoch('2026-12-20T09:00:00+07:00'), bkkMs('2026-12-17T10:00:00+07:00'))
    ).toMatchObject({ dateText: '19 ธันวาคม 2569', timeText: '23:59 น.', capped: true });

    expect(
      computePaymentDeadline(bkkEpoch('2026-12-18T09:00:00+07:00'), bkkMs('2026-12-17T10:00:00+07:00'))
    ).toMatchObject({ dateText: '17 ธันวาคม 2569', timeText: '23:59 น.', capped: true });

    expect(
      computePaymentDeadline(bkkEpoch('2026-12-17T13:30:00+07:00'), bkkMs('2026-12-17T08:00:00+07:00'))
    ).toMatchObject({ dateText: '17 ธันวาคม 2569', timeText: '13:30 น.', capped: true });

    expect(
      computePaymentDeadline(bkkEpoch('2027-01-10T09:00:00+07:00'), bkkMs('2026-12-30T10:00:00+07:00'))
    ).toMatchObject({ dateText: '4 มกราคม 2570', timeText: '23:59 น.', capped: false });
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

  it('28.8 superadmin uploads/deletes payment QR Code and it appears in Round 2 email, test email, and /api/payments/[token]', async () => {
    expect((await emailQrPOST(new NextRequest('http://localhost:3000/api/admin/email-settings/qr', { method: 'POST' }))).status).toBe(401);
    for (const token of [adminToken, staffToken]) {
      expect(
        (
          await emailQrPOST(
            new NextRequest('http://localhost:3000/api/admin/email-settings/qr', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', cookie: `admin_session=${token}` },
              body: JSON.stringify({ filename: 'qr.png', mimeType: 'image/png', base64: SMALL_BASE64 }),
            })
          )
        ).status
      ).toBe(403);
    }

    const upRes = await emailQrPOST(
      new NextRequest('http://localhost:3000/api/admin/email-settings/qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${superadminToken}` },
        body: JSON.stringify({ filename: 'ktb-qr.png', mimeType: 'image/png', base64: SMALL_BASE64 }),
      })
    );
    expect(upRes.status).toBe(200);
    const upData = (await upRes.json()) as any;
    const qrUrl = upData.bank_info.qr_code_url as string;
    expect(qrUrl).toContain('https://lh3.googleusercontent.com/d/');
    expect(gasCalls[0].action).toBe('upload_image');
    expect(gasCalls[0].folder).toBe('layouts');
    expect(gasCalls[0].filename).toContain('payment_qr_');

    // The transfer sample renders the uploaded QR Code
    gasCalls = [];
    const testRes = await emailSettingsPOST(
      new NextRequest('http://localhost:3000/api/admin/email-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${superadminToken}` },
        body: JSON.stringify({ to: 'admin@example.com' }),
      })
    );
    expect(testRes.status).toBe(200);
    const testEmailCall = gasCalls.find((c) => c.action === 'send_email' && c.subject.includes('BK-SAMPLE-02'));
    expect(testEmailCall.htmlBody).toContain(qrUrl);
    expect(testEmailCall.htmlBody).toContain('เปิดดูภาพ QR Code');
    expect(testEmailCall.textBody).toContain(qrUrl);

    // Create paid booking & free booking
    const paidRes = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingPayload()),
      })
    );
    const paidId = ((await paidRes.json()) as any).booking.id as string;
    const freeRes = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          bookingPayload({
            starts_at: nine + 86400,
            ends_at: nine + 86400 + 3 * H,
            meeting_type: 'internal',
            items: [],
          })
        ),
      })
    );
    const freeId = ((await freeRes.json()) as any).booking.id as string;

    // Approve paid booking -> Round 2 email includes QR Code & /api/payments/[token] exposes it
    gasCalls = [];
    await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${paidId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: paidId }) }
    );
    const paidEmail = gasCalls.find((c) => c.action === 'send_email');
    expect(paidEmail.htmlBody).toContain(qrUrl);
    expect(paidEmail.htmlBody).toContain('สแกน QR Code เพื่อโอนชำระเงิน');
    expect(paidEmail.textBody).toContain(qrUrl);

    const paidRow = await db.prepare('SELECT payment_token FROM bookings WHERE id = ?').bind(paidId).first<{ payment_token: string }>();
    const payGet = await paymentGET(new NextRequest(`http://localhost:3000/api/payments/${paidRow!.payment_token}`), {
      params: Promise.resolve({ token: paidRow!.payment_token }),
    });
    expect(payGet.status).toBe(200);
    const payGetData = (await payGet.json()) as any;
    expect(payGetData.bank_info.qr_code_url).toBe(qrUrl);

    // Approve free internal booking -> hides QR Code & bank info
    gasCalls = [];
    await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${freeId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: freeId }) }
    );
    const freeEmail = gasCalls.find((c) => c.action === 'send_email');
    expect(freeEmail.htmlBody).not.toContain(qrUrl);
    expect(freeEmail.textBody).not.toContain(qrUrl);

    // Delete QR Code -> clears qr_code_url
    const delRes = await emailQrDELETE(
      new NextRequest('http://localhost:3000/api/admin/email-settings/qr', {
        method: 'DELETE',
        headers: { cookie: `admin_session=${superadminToken}` },
      })
    );
    expect(delRes.status).toBe(200);
    const delData = (await delRes.json()) as any;
    expect(delData.bank_info.qr_code_url).toBe('');
  });

  it('28.9 admin list counts & filters payment_submitted and supports offline verification without slip', async () => {
    const create = async (offsetDays: number) => {
      const res = await bookingPOST(
        new NextRequest('http://localhost:3000/api/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            bookingPayload({
              starts_at: nine + offsetDays * 86400,
              ends_at: nine + offsetDays * 86400 + 3 * H,
            })
          ),
        })
      );
      return ((await res.json()) as any).booking.id as string;
    };

    const idSubmitted = await create(1);
    const idOffline = await create(2);
    for (const id of [idSubmitted, idOffline]) {
      await statusPATCH(
        new NextRequest(`http://localhost:3000/api/bookings/${id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
          body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
        }),
        { params: Promise.resolve({ id }) }
      );
    }

    const row = await db.prepare('SELECT payment_token FROM bookings WHERE id = ?').bind(idSubmitted).first<{ payment_token: string }>();
    await paymentPOST(
      new NextRequest(`http://localhost:3000/api/payments/${row!.payment_token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: 'slip.webp', mimeType: 'image/webp', base64: SMALL_BASE64 }),
      }),
      { params: Promise.resolve({ token: row!.payment_token }) }
    );

    const filtered = await getAdminBookingsPage(db, new URLSearchParams('status=payment_submitted'));
    expect(filtered.payment_submitted_count).toBe(1);
    expect(filtered.total).toBe(1);
    expect(filtered.bookings.map((b) => b.id)).toEqual([idSubmitted]);

    // Verify offline booking without a slip URL, with note
    const offlinePatch = await adminPaymentPATCH(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${idOffline}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ payment_status: 'verified', payment_note: 'รับเงินสดหน้าเคาน์เตอร์' }),
      }),
      { params: Promise.resolve({ id: idOffline }) }
    );
    expect(offlinePatch.status).toBe(200);
    const offlineData = (await offlinePatch.json()) as any;
    expect(offlineData.payment_status).toBe('verified');
    expect(offlineData.payment_note).toBe('รับเงินสดหน้าเคาน์เตอร์');

    // Empty payment_note preserves existing note via COALESCE
    const emptyNoteReject = await adminPaymentPATCH(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${idOffline}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ payment_status: 'rejected', payment_note: '   ' }),
      }),
      { params: Promise.resolve({ id: idOffline }) }
    );
    expect(emptyNoteReject.status).toBe(200);
    const afterRow = await db
      .prepare('SELECT payment_status, payment_note, payment_verified_at FROM bookings WHERE id = ?')
      .bind(idOffline)
      .first<{ payment_status: string; payment_note: string | null; payment_verified_at: number | null }>();
    expect(afterRow?.payment_status).toBe('rejected');
    expect(afterRow?.payment_note).toBe('รับเงินสดหน้าเคาน์เตอร์');
    expect(afterRow?.payment_verified_at).toBeNull();
  });

  it('28.10 notifies LINE and Telegram on slip upload without leaking email or invoice PII', async () => {
    process.env.LINE_CHANNEL_ACCESS_TOKEN = 'line-test-token';
    process.env.LINE_GROUP_ID = 'C_test_group';
    const tgKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.TELEGRAM_ENCRYPTION_KEY = tgKey;

    await db.prepare(`INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('line_notify_enabled', '1', 0)`).run();
    await saveTelegramConfig(db, '123456:TEST_TG_TOKEN', '-100999', 'test_bot', tgKey);

    const linePayloads: any[] = [];
    const tgPayloads: any[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (url.includes('api.line.me/v2/bot/message/push')) {
          linePayloads.push(body);
          return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (url.includes('api.telegram.org/bot')) {
          tgPayloads.push(body);
          return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        gasCalls.push(body);
        if (body.action === 'upload_image') {
          const id = `drive_file_${gasCalls.length}`;
          return new Response(
            JSON.stringify({ ok: true, fileId: id, fileUrl: `https://lh3.googleusercontent.com/d/${id}`, name: body.filename }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (body.action === 'send_email') {
          return new Response(JSON.stringify({ ok: true, remainingQuota: 99 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: false }), { status: 400 });
      })
    );

    const res = await bookingPOST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          bookingPayload({
            coordinator_email: 'private-booker@example.com',
            invoice: { name: 'หน่วยงานลับ', address: '999 ที่อยู่ลับ', tax_id: TAX_ID, branch: 'สำนักงานใหญ่' },
          })
        ),
      })
    );
    const created = ((await res.json()) as any).booking;

    await statusPATCH(
      new NextRequest(`http://localhost:3000/api/bookings/${created.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: `admin_session=${adminToken}` },
        body: JSON.stringify({ from_status: 'pending', to_status: 'approved' }),
      }),
      { params: Promise.resolve({ id: created.id }) }
    );

    const row = await db.prepare('SELECT payment_token FROM bookings WHERE id = ?').bind(created.id).first<{ payment_token: string }>();
    linePayloads.length = 0;
    tgPayloads.length = 0;

    const slipRes = await paymentPOST(
      new NextRequest(`http://localhost:3000/api/payments/${row!.payment_token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: 'slip.webp',
          mimeType: 'image/webp',
          base64: SMALL_BASE64,
          payment_note: 'โอนผ่าน SCB',
        }),
      }),
      { params: Promise.resolve({ token: row!.payment_token }) }
    );
    expect(slipRes.status).toBe(200);

    expect(linePayloads).toHaveLength(1);
    const lineText = JSON.stringify(linePayloads[0]);
    expect(lineText).toContain(created.booking_code);
    expect(lineText).toContain('ประชุมวิชาการ');
    expect(lineText).toContain('โอนผ่าน SCB');
    expect(lineText).not.toContain('private-booker@example.com');
    expect(lineText).not.toContain(TAX_ID);

    expect(tgPayloads).toHaveLength(1);
    const tgText = String(tgPayloads[0].text ?? '');
    expect(tgText).toContain(created.booking_code);
    expect(tgText).toContain('ประชุมวิชาการ');
    expect(tgText).toContain('โอนผ่าน SCB');
    expect(tgText).not.toContain('private-booker@example.com');
    expect(tgText).not.toContain(TAX_ID);
  });
});
