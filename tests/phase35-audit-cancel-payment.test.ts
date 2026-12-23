import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic, updateBookingStatus, updatePendingBooking, deleteBooking } from '../lib/booking-service';
import { computePaymentDeadline, paymentDeadlineText } from '../lib/email-service';
import { POST as selfCancel } from '../app/api/bookings/self-cancel/route';
import { CreateBookingPayload } from '../lib/types';

const DAY = 86400;
// 09:00 Bangkok, `days` from today
const at = (days: number) => Math.floor((Date.now() / 1000 + 7 * 3600) / DAY + days) * DAY + 2 * 3600;

describe('Phase 35: audit log, booker self-cancel, payment method', () => {
  let db: D1Database;
  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const payload = (over: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(), room_id: 'floor7', activity_name: 'ทดสอบ', coordinator_name: 'สมชาย',
    coordinator_phone: '0812345678', meeting_type: 'seminar', attendees_count: 10, staff_count: 2,
    table_layout: 'classroom', vvip_seats: 0, vip_seats: 0, starts_at: at(10), ends_at: at(10) + 3 * 3600, items: [], ...over,
  });
  const cancel = (code: string, last4 = '5678') =>
    selfCancel(new NextRequest('http://localhost/api/bookings/self-cancel', { method: 'POST', body: JSON.stringify({ code, phone_last4: last4 }) }));
  const audit = async () =>
    (await db.prepare('SELECT to_status, actor FROM booking_audit ORDER BY id').all<{ to_status: string; actor: string }>()).results;

  it('stores the payment method on every day and rejects unknown values', async () => {
    const { booking } = await createBookingAtomic(db, payload({ days: 3, payment_method: 'cash' }));
    const { results } = await db.prepare('SELECT payment_method FROM bookings WHERE id = ? OR booking_group_id = ?').bind(booking.id, booking.id).all();
    expect(results).toEqual([{ payment_method: 'cash' }, { payment_method: 'cash' }, { payment_method: 'cash' }]);
    await expect(createBookingAtomic(db, payload({ payment_method: 'bitcoin' as never, starts_at: at(20), ends_at: at(20) + 3 * 3600 }))).rejects.toThrow('ช่องทางชำระเงิน');
  });

  it('self-cancel needs the right digits, then cancels and is audited; history survives deletion', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    expect((await cancel(booking.booking_code, '0000')).status).toBe(404);
    expect((await cancel(booking.booking_code)).status).toBe(200);
    await deleteBooking(db, booking.id, 'root');
    expect(await audit()).toEqual([
      { to_status: 'pending', actor: 'ผู้จอง' },
      { to_status: 'cancelled', actor: 'ผู้จอง' },
      { to_status: 'deleted', actor: 'root' },
    ]);
  });

  it('self-cancel is refused on the day of use and after a slip was sent', async () => {
    const paid = (await createBookingAtomic(db, payload())).booking;
    await db.prepare("UPDATE bookings SET payment_status = 'submitted', payment_slip_uploaded_at = 1 WHERE id = ?").bind(paid.id).run();
    expect((await cancel(paid.booking_code)).status).toBe(409);
    await expect(updateBookingStatus(db, paid.id, 'pending', 'cancelled', 'booker', 'x', { requireUnpaid: true })).rejects.toThrow();

    const soon = (await createBookingAtomic(db, payload({ starts_at: at(3), ends_at: at(3) + 3 * 3600 }))).booking;
    await db.prepare('UPDATE bookings SET starts_at = ? WHERE id = ?').bind(Math.floor(Date.now() / 1000), soon.id).run();
    expect((await cancel(soon.booking_code)).status).toBe(409);
  });

  it('only allowApproved (superadmin) edits an approved booking, and it stays approved', async () => {
    const p = payload();
    const { booking } = await createBookingAtomic(db, p);
    await updateBookingStatus(db, booking.id, 'pending', 'approved', 'admin_chookait');
    const edit = { ...p, items: undefined, activity_name: 'ชื่อใหม่', coordinator_name: 'สมหญิง' };
    await expect(updatePendingBooking(db, booking.id, edit as never, 'admin_chookait')).rejects.toThrow('pending');
    const res = await updatePendingBooking(db, booking.id, edit as never, 'admin_chookait', { allowApproved: true });
    expect(res.status).toBe('approved');
    expect(res.summary).toContain('สมชาย → สมหญิง');
    const row = await db.prepare('SELECT status, activity_name FROM bookings WHERE id = ?').bind(booking.id).first();
    expect(row).toEqual({ status: 'approved', activity_name: 'ชื่อใหม่' });
  });

  it('internal units pay within 3 days of the first day of use (cash closes 16:30)', () => {
    const t = (s: string) => Date.parse(s);
    const start = t('2026-12-28T09:00:00+07:00') / 1000;
    expect(computePaymentDeadline(start, t('2026-12-20T10:00:00+07:00'), 'internal'))
      .toMatchObject({ dateText: '31 ธันวาคม 2569', timeText: '23:59 น.', overdue: false });
    expect(computePaymentDeadline(start, t('2026-12-20T10:00:00+07:00'), 'internal', true))
      .toMatchObject({ dateText: '31 ธันวาคม 2569', timeText: '16:30 น.' });
    // approved after the event started: count from the approval day
    expect(computePaymentDeadline(start, t('2026-12-29T10:00:00+07:00'), 'internal'))
      .toMatchObject({ dateText: '1 มกราคม 2570', overdue: false });
  });

  it('cash with no counter hours left before the start asks the booker to contact staff', () => {
    const t = (s: string) => Date.parse(s);
    const text = (start: string, approved: string, cash = true) =>
      paymentDeadlineText(t(start) / 1000, 'seminar', t(approved), cash);
    // 07:00 start, approved after the counter closed; and an evening event approved the same day after closing
    expect(text('2026-12-18T07:00:00+07:00', '2026-12-17T17:00:00+07:00')).toContain('กรุณาติดต่อ');
    expect(text('2026-12-18T18:00:00+07:00', '2026-12-18T16:30:00+07:00')).toContain('กรุณาติดต่อ');
    // counter still open before the start, or a bank transfer: keep the date
    expect(text('2026-12-18T09:00:00+07:00', '2026-12-17T17:00:00+07:00')).toContain('ชำระก่อนเริ่มใช้งาน (');
    expect(text('2026-12-18T07:00:00+07:00', '2026-12-18T06:00:00+07:00', false)).toContain('ชำระก่อนเริ่มใช้งาน (');
  });

  it('external cash approved after the counter closed on the eve pays before the start', () => {
    const t = (s: string) => Date.parse(s);
    expect(computePaymentDeadline(t('2026-12-18T09:00:00+07:00') / 1000, t('2026-12-17T17:00:00+07:00'), 'seminar', true))
      .toMatchObject({ dateText: '18 ธันวาคม 2569', timeText: '09:00 น.', overdue: true });
  });
});
