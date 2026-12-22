import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { createSessionToken } from './session';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic, updateBookingStatus } from '../lib/booking-service';
import { PATCH } from '../app/api/bookings/[id]/status/route';
import { CreateBookingPayload } from '../lib/types';

const DAY = 86400;
const start = Math.floor(Date.now() / 1000 / DAY + 10) * DAY + 2 * 3600;

describe('Phase 36: superadmin rejects an approved booking', () => {
  let db: D1Database;
  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const approved = async () => {
    const { booking } = await createBookingAtomic(db, {
      request_key: crypto.randomUUID(), room_id: 'floor7', activity_name: 'ทดสอบ', coordinator_name: 'สมชาย',
      coordinator_phone: '0812345678', meeting_type: 'seminar', attendees_count: 10, staff_count: 2,
      table_layout: 'classroom', vvip_seats: 0, vip_seats: 0, starts_at: start, ends_at: start + 3 * 3600,
      items: [], days: 2,
    } as CreateBookingPayload);
    await updateBookingStatus(db, booking.id, 'pending', 'approved', 'admin_chookait');
    return booking.id;
  };

  const reject = async (id: string, role: 'admin' | 'superadmin', reason = 'ห้องปิดซ่อม') => {
    const token = await createSessionToken({ adminId: `id_${role}`, username: `u_${role}`, displayName: role, role });
    const req = new NextRequest(`http://localhost/api/bookings/${id}/status`, {
      method: 'PATCH',
      headers: { cookie: `admin_session=${token}` },
      body: JSON.stringify({ from_status: 'approved', to_status: 'rejected', reason }),
    });
    return PATCH(req, { params: Promise.resolve({ id }) });
  };

  const statuses = async (id: string) =>
    (await db.prepare('SELECT status FROM bookings WHERE id = ? OR booking_group_id = ?').bind(id, id).all<{ status: string }>())
      .results.map((r) => r.status);

  it('admin is refused', async () => {
    const id = await approved();
    expect((await reject(id, 'admin')).status).toBe(403);
    expect(await statuses(id)).toEqual(['approved', 'approved']);
  });

  it('superadmin needs a reason, then every day of the booking is rejected', async () => {
    const id = await approved();
    expect((await reject(id, 'superadmin', ' ')).status).toBe(400);
    expect((await reject(id, 'superadmin')).status).toBe(200);
    expect(await statuses(id)).toEqual(['rejected', 'rejected']);
  });

  it.each([
    "payment_slip_uploaded_at = 1, payment_status = 'submitted'",
    "payment_status = 'verified'",
  ])('is blocked once money is involved: %s', async (set) => {
    const id = await approved();
    await db.prepare(`UPDATE bookings SET ${set} WHERE id = ?`).bind(id).run();
    const res = await reject(id, 'superadmin');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('ชำระเงิน');
    expect(await statuses(id)).toEqual(['approved', 'approved']);
  });

  it('the service still refuses it without the explicit option', async () => {
    const id = await approved();
    await expect(updateBookingStatus(db, id, 'approved', 'rejected', 'x', 'y')).rejects.toThrow('approved');
  });
});
