import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { POST } from '../app/api/bookings/route';
import { createBookingAtomic, BookingConflictError, ValidationError } from '../lib/booking-service';
import { CreateBookingPayload, isValidThaiTaxId, isValidEmail, isSduEmail } from '../lib/types';
import { pendingText, approvedText } from '../lib/telegram-service';
import { buildLinePendingFlexMessage, buildLineFlexMessage } from '../lib/line-service';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;
const DAY = 86400;

/** Build a valid 13-digit tax ID from 12 digits (mod-11 check digit). */
function withCheckDigit(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (13 - i);
  return first12 + String((11 - (sum % 11)) % 10);
}
const TAX_ID = withCheckDigit('010553600031');

describe('Phase 14: organization, invoice, setup time and extra details', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'สัมมนาเครือข่าย',
    coordinator_name: 'ผู้ประสานงาน',
    coordinator_phone: '0891234567',
    coordinator_email: 'coord@example.com',
    organization_name: 'สำนักงานสาธารณสุขจังหวัดลำปาง', accept_terms: true,
    meeting_type: 'seminar',
    attendees_count: 50,
    staff_count: 5,
    table_layout: 'theater',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [],
    ...o,
  });

  const post = (body: unknown) =>
    POST(new NextRequest('http://localhost/api/bookings', { method: 'POST', body: JSON.stringify(body) }));

  it('14.1 tax ID and email validators', () => {
    expect(isValidThaiTaxId(TAX_ID)).toBe(true);
    expect(isValidThaiTaxId(TAX_ID.slice(0, 12) + String((Number(TAX_ID[12]) + 1) % 10))).toBe(false);
    expect(isValidThaiTaxId('123')).toBe(false);
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isSduEmail('staff@dusit.ac.th')).toBe(true);
    expect(isSduEmail('staff@lampang.dusit.ac.th')).toBe(true);
    expect(isSduEmail('USER@LIVE.DUSIT.AC.TH')).toBe(true);
    expect(isSduEmail('user@gmail.com')).toBe(false);
    expect(isSduEmail('user@notdusit.ac.th')).toBe(false);
    expect(isSduEmail('')).toBe(false);
  });

  it('14.2 stores organization, email, invoice, setup time and extra details', async () => {
    const { booking } = await createBookingAtomic(db, payload({
      coordinator_email: 'contact@example.go.th',
      invoice: { name: 'สสจ.ลำปาง', address: '1 ถ.ตัวอย่าง ลำปาง', tax_id: TAX_ID, branch: 'สำนักงานใหญ่' },
      setup_starts_at: nine - 2 * H,
      extra_details: { diet: { halal: 3, vegetarian: 2, allergy_note: 'แพ้กุ้ง 1 คน' }, snack_times: { morning: '10:00' } },
    }));
    expect(booking.organization_name).toBe('สำนักงานสาธารณสุขจังหวัดลำปาง');
    expect(booking.coordinator_email).toBe('contact@example.go.th');
    expect(booking.invoice_requested).toBe(1);
    expect(booking.invoice_tax_id).toBe(TAX_ID);
    expect(booking.setup_starts_at).toBe(nine - 2 * H);
    expect(booking.starts_at).toBe(nine); // event time unchanged
    expect(JSON.parse(booking.extra_details!).diet.halal).toBe(3);
  });

  it('14.2b invoice branch is optional: null/empty/missing is stored as NULL, a value is kept', async () => {
    const base = { name: 'หน่วยงานไม่มีสาขา', address: '1 ถ.ตัวอย่าง', tax_id: TAX_ID };
    const none = await createBookingAtomic(db, payload({ invoice: { ...base, branch: null } }));
    expect(none.booking.invoice_requested).toBe(1);
    expect(none.booking.invoice_branch).toBeNull();
    const blank = await createBookingAtomic(db, payload({ room_id: 'floor7', invoice: { ...base, branch: '  ' } }));
    expect(blank.booking.invoice_branch).toBeNull();
    const missing = await createBookingAtomic(db, payload({ room_id: 'floor7', starts_at: nine + 4 * H, ends_at: nine + 6 * H, invoice: { ...base } }));
    expect(missing.booking.invoice_branch).toBeNull();
    const branch = await createBookingAtomic(db, payload({ room_id: 'floor7', starts_at: nine + 7 * H, ends_at: nine + 9 * H, invoice: { ...base, branch: ' 00001 ' } }));
    expect(branch.booking.invoice_branch).toBe('00001');
  });

  it('14.3 old-style payloads (no new fields) still work at the service level', async () => {
    const { booking } = await createBookingAtomic(db, payload({ organization_name: undefined }));
    expect(booking.organization_name).toBeNull();
    expect(booking.invoice_requested).toBe(0);
    expect(booking.setup_starts_at).toBeNull();
    expect(booking.extra_details).toBeNull();
  });

  it('14.4 rejects invalid email, tax ID, incomplete invoice and out-of-range setup time', async () => {
    await expect(createBookingAtomic(db, payload({ coordinator_email: 'bad' }))).rejects.toThrow(ValidationError);
    await expect(createBookingAtomic(db, payload({
      invoice: { name: 'x', address: 'y', tax_id: '1234567890123', branch: 'สำนักงานใหญ่' },
    }))).rejects.toThrow(/ผู้เสียภาษี/);
    await expect(createBookingAtomic(db, payload({
      invoice: { name: 'x', address: '', tax_id: TAX_ID, branch: 'สำนักงานใหญ่' },
    }))).rejects.toThrow(ValidationError);
    // not before the start
    await expect(createBookingAtomic(db, payload({ setup_starts_at: nine }))).rejects.toThrow(/จัดเตรียม/);
    // early setup before 06:00 (05:00 on the event day) is now allowed
    const okEarly = await createBookingAtomic(db, payload({
      room_id: 'hybridLearning',
      table_layout: 'boardroom',
      attendees_count: 30,
      starts_at: nine - 2 * H,
      ends_at: nine + H,
      setup_starts_at: nine - 4 * H,
      request_key: 'setup-early-0500',
    }));
    expect(okEarly.booking.setup_starts_at).toBe(nine - 4 * H);
    await expect(createBookingAtomic(db, payload({
      extra_details: { snack_times: { morning: '25:00' } },
    }))).rejects.toThrow(ValidationError);
  });

  const ev = nine + 5 * DAY; // event 5 days out, so setup days earlier are still in the future

  it('14.4b setup may start up to 2 calendar days before the event day at any hour', async () => {
    const ok1 = await createBookingAtomic(db, payload({ starts_at: ev, ends_at: ev + 3 * H, setup_starts_at: ev - DAY, request_key: 'setup-1d' }));
    expect(ok1.booking.setup_starts_at).toBe(ev - DAY);
    const ok2 = await createBookingAtomic(db, payload({ starts_at: ev, ends_at: ev + 3 * H, setup_starts_at: ev - 2 * DAY, room_id: 'floor7', request_key: 'setup-2d' }));
    expect(ok2.booking.setup_starts_at).toBe(ev - 2 * DAY);
    // 3 days before: too early
    await expect(createBookingAtomic(db, payload({ starts_at: ev, ends_at: ev + 3 * H, setup_starts_at: ev - 3 * DAY, request_key: 'setup-3d' }))).rejects.toThrow(/จัดเตรียม/);
    // previous day 20:00 (after 19:00): now allowed
    const okLateSetup = await createBookingAtomic(db, payload({ starts_at: ev, ends_at: ev + 3 * H, setup_starts_at: ev - DAY + 11 * H, room_id: 'hybridLearning', table_layout: 'boardroom', attendees_count: 30, request_key: 'setup-late-2000' }));
    expect(okLateSetup.booking.setup_starts_at).toBe(ev - DAY + 11 * H);
  });

  it('14.4d rejects a setup day that has already passed', async () => {
    // event tomorrow 09:00; setup 2 days before = yesterday
    await expect(createBookingAtomic(db, payload({ setup_starts_at: nine - 2 * DAY, request_key: 'setup-past' }))).rejects.toThrow(/ผ่านมาแล้ว/);
  });

  it('14.4e rejects a setup time earlier today that has already passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime((nine + 5 * H) * 1000); // 14:00 on the event day
    try {
      // event 15:00-17:00, setup 07:00 the same day: already over
      await expect(createBookingAtomic(db, payload({ starts_at: nine + 6 * H, ends_at: nine + 8 * H, setup_starts_at: nine - 2 * H, request_key: 'setup-past-today' }))).rejects.toThrow(/ผ่านมาแล้ว/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('14.4c a setup 2 days earlier holds the room on those days', async () => {
    await createBookingAtomic(db, payload({ starts_at: ev, ends_at: ev + 3 * H, setup_starts_at: ev - 2 * DAY })); // holds from 09:00 two days before
    await expect(createBookingAtomic(db, payload({
      starts_at: ev - DAY, ends_at: ev - DAY + 3 * H, request_key: 'clash-mid',
    }))).rejects.toThrow(BookingConflictError);
  });

  it('14.5 setup time holds the room: overlaps with an earlier booking conflict', async () => {
    // existing 06:00-08:00
    await createBookingAtomic(db, payload({ starts_at: nine - 3 * H, ends_at: nine - H }));
    // new 09:00-12:00 without setup: free
    await createBookingAtomic(db, payload({ starts_at: nine, ends_at: nine + 3 * H, room_id: 'floor7' }));
    // new 09:00-12:00 on floor2 with setup 07:30: clashes with 06:00-08:00
    await expect(createBookingAtomic(db, payload({ setup_starts_at: nine - 1.5 * H }))).rejects.toThrow(BookingConflictError);
    // with setup 08:00: back-to-back is free
    await createBookingAtomic(db, payload({ setup_starts_at: nine - H }));
  });

  it('14.6 an existing booking\'s setup time blocks later requests', async () => {
    await createBookingAtomic(db, payload({ starts_at: nine + H, ends_at: nine + 4 * H, setup_starts_at: nine - H })); // holds 08:00-13:00
    await expect(createBookingAtomic(db, payload({ starts_at: nine - 3 * H, ends_at: nine - 0.5 * H }))).rejects.toThrow(BookingConflictError); // 06:00-08:30
  });

  it('14.6b availability API reports the busy range from the setup time', async () => {
    const { GET } = await import('../app/api/availability/route');
    await createBookingAtomic(db, payload({ setup_starts_at: nine - 2 * H })); // holds 07:00-12:00
    const bkk = new Date((nine + 7 * H) * 1000).toISOString().slice(0, 10);
    const res = await GET(new NextRequest(`http://localhost/api/availability?room=floor2&date=${bkk}`));
    const data: any = await res.json();
    expect(data.busy).toHaveLength(1);
    expect(data.busy[0].starts_at).toBe(nine - 2 * H);
    expect(data.busy[0].ends_at).toBe(nine + 3 * H);
  });

  it('14.7 multi-day: setup holds day 1 only, extras repeat on every day', async () => {
    await createBookingAtomic(db, payload({
      days: 2,
      setup_starts_at: nine - H,
      extra_details: { snack_times: { afternoon: '14:30' } },
    }));
    const { results } = await db.prepare('SELECT * FROM bookings ORDER BY day_index').all<any>();
    expect(results).toHaveLength(2);
    expect(results![0].setup_starts_at).toBe(nine - H);
    expect(results![1].setup_starts_at).toBeNull();
    expect(results![1].starts_at).toBe(nine + DAY);
    expect(results!.every((r: any) => r.organization_name === 'สำนักงานสาธารณสุขจังหวัดลำปาง')).toBe(true);
  });

  it('14.8 POST /api/bookings requires organization_name', async () => {
    const res = await post(payload({ organization_name: '  ' }));
    expect(res.status).toBe(400);
    const ok = await post(payload());
    expect(ok.status).toBe(200);
    const data: any = await ok.json();
    expect(data.booking.organization_name).toBe('สำนักงานสาธารณสุขจังหวัดลำปาง');
  });

  it('14.9 notifications show organization + extras but never email, address or tax ID', async () => {
    const { booking } = await createBookingAtomic(db, payload({
      coordinator_email: 'secret@example.com',
      invoice: { name: 'สสจ.ลำปาง', address: '99 ถนนลับ', tax_id: TAX_ID, branch: 'สำนักงานใหญ่' },
      setup_starts_at: nine - H,
      extra_details: { diet: { halal: 4 }, snack_times: { morning: '10:00', afternoon: '14:30' } },
    }));
    const b: any = { ...booking, items: [] };
    const pendingOutputs = [pendingText(b), JSON.stringify(buildLinePendingFlexMessage(b))];
    const approvedOutputs = [approvedText(b), JSON.stringify(buildLineFlexMessage(b))];
    for (const text of [...pendingOutputs, ...approvedOutputs]) {
      expect(text).toContain('สำนักงานสาธารณสุขจังหวัดลำปาง');
      expect(text).not.toContain(TAX_ID);
      expect(text).not.toContain('secret@example.com');
      expect(text).not.toContain('99 ถนนลับ');
    }
    for (const text of approvedOutputs) {
      expect(text).toContain('ฮาลาล 4');
      expect(text).toContain('เช้า 10:00');
      expect(text).toContain('08:00'); // setup time
    }
    for (const text of pendingOutputs) {
      expect(text).not.toContain('ฮาลาล 4');
      expect(text).not.toContain('เช้า 10:00');
    }
  });

  it('14.10 POST /api/bookings requires a valid email for both internal and external bookings (any domain)', async () => {
    for (const badEmail of [undefined, '', '   ', 'not-an-email']) {
      expect((await post(payload({ meeting_type: 'internal', coordinator_email: badEmail }))).status).toBe(400);
      expect((await post(payload({ meeting_type: 'seminar', coordinator_email: badEmail }))).status).toBe(400);
    }
    const okNonSdu = await post(payload({ meeting_type: 'internal', coordinator_email: 'user@gmail.com' }));
    expect(okNonSdu.status).toBe(200);
    const okRoot = await post(payload({ room_id: 'floor7', meeting_type: 'internal', coordinator_email: 'staff@dusit.ac.th' }));
    expect(okRoot.status).toBe(200);
    const okSub = await post(payload({
      room_id: 'hybridLearning',
      table_layout: 'boardroom',
      attendees_count: 30,
      meeting_type: 'internal',
      coordinator_email: 'officer@lampang.dusit.ac.th',
    }));
    expect(okSub.status).toBe(200);
  });
});
