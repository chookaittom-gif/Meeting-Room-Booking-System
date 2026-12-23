import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { GET as publicRoomFeesGET } from '../app/api/room-fees/route';
import {
  GET as adminRoomFeesGET,
  PUT as adminRoomFeesPUT,
  DELETE as adminRoomFeesDELETE,
} from '../app/api/admin/room-fees/route';
import { createBookingAtomic, updateBookingMeetingType } from '../lib/booking-service';
import { CreateBookingPayload, ROOM_FEE_CATALOG } from '../lib/types';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;
const DAY = 86400;

function allRoomFeesPayload(
  overrides: Record<string, { seminar?: number; wedding?: number }> = {}
) {
  const rooms: Record<string, { seminar: number; wedding: number }> = {};
  for (const [roomId, base] of Object.entries(ROOM_FEE_CATALOG)) {
    rooms[roomId] = {
      seminar: overrides[roomId]?.seminar ?? base.seminar.dailyRate,
      wedding: overrides[roomId]?.wedding ?? base.wedding.dailyRate,
    };
  }
  return rooms;
}

describe('Phase 29: admin & superadmin room fee management', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
    setTestDatabase(db);
  });

  const makeAdminReq = (
    method: 'GET' | 'PUT' | 'DELETE',
    opts: { token?: string; body?: unknown } = {}
  ) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (opts.token) headers.cookie = `admin_session=${opts.token}`;
    return new NextRequest('http://localhost:3000/api/admin/room-fees', {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  };

  const bookingPayload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'ประชุมวิชาการ',
    coordinator_name: 'ผู้ประสานงาน',
    coordinator_phone: '0891234567',
    organization_name: 'หน่วยงานทดสอบ',
    accept_terms: true,
    meeting_type: 'seminar',
    attendees_count: 50,
    staff_count: 0,
    table_layout: 'theater',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [],
    ...o,
  });

  it('29.1 GET /api/room-fees returns defaults when no overrides exist', async () => {
    const res = await publicRoomFeesGET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.catalog.floor2.seminar.dailyRate).toBe(15000);
    expect(data.catalog.floor2.seminar.deposit).toBe(7500);
    expect(data.catalog.floor7.wedding.dailyRate).toBe(35000);
    expect(data.catalog.hybridLearning.seminar.dailyRate).toBe(8000);
    expect(data.catalog.floor2.internal.dailyRate).toBe(15000);
    expect(data.catalog.floor2.internal.deposit).toBe(7500);
  });

  it('29.2 rejects unauthenticated (401) and staff (403) requests on /api/admin/room-fees', async () => {
    expect((await adminRoomFeesGET(makeAdminReq('GET'))).status).toBe(401);
    expect(
      (await adminRoomFeesPUT(makeAdminReq('PUT', { body: { rooms: allRoomFeesPayload() } }))).status
    ).toBe(401);
    expect((await adminRoomFeesDELETE(makeAdminReq('DELETE'))).status).toBe(401);

    const staffToken = await createSessionToken({
      adminId: 'staff_user',
      username: 'staff_user',
      displayName: 'เจ้าหน้าที่ฝ่ายอาหาร',
      role: 'staff',
    });

    expect((await adminRoomFeesGET(makeAdminReq('GET', { token: staffToken }))).status).toBe(403);
    expect(
      (
        await adminRoomFeesPUT(
          makeAdminReq('PUT', { token: staffToken, body: { rooms: allRoomFeesPayload() } })
        )
      ).status
    ).toBe(403);
    expect((await adminRoomFeesDELETE(makeAdminReq('DELETE', { token: staffToken }))).status).toBe(403);
  });

  it('29.3 allows admin and superadmin to update & reset room fees with auto 50% deposit and synced small_group', async () => {
    const adminToken = await createSessionToken({
      adminId: 'admin_user',
      username: 'admin_user',
      displayName: 'ผู้ดูแลระบบ',
      role: 'admin',
    });
    const superadminToken = await createSessionToken({
      adminId: 'admin_chookait',
      username: 'chookait',
      displayName: 'ชูเกียรติ กุศลสถิตย์',
      role: 'superadmin',
    });

    const putRes = await adminRoomFeesPUT(
      makeAdminReq('PUT', {
        token: adminToken,
        body: {
          rooms: allRoomFeesPayload({
            floor2: { seminar: 18000, wedding: 24000 },
            hybridLearning: { seminar: 9500 },
          }),
        },
      })
    );
    expect(putRes.status).toBe(200);
    const putData = (await putRes.json()) as any;
    expect(putData.catalog.floor2.seminar.dailyRate).toBe(18000);
    expect(putData.catalog.floor2.seminar.deposit).toBe(9000);
    expect(putData.catalog.floor2.small_group.dailyRate).toBe(18000);
    expect(putData.catalog.floor2.small_group.deposit).toBe(9000);
    expect(putData.catalog.floor2.wedding.dailyRate).toBe(24000);
    expect(putData.catalog.floor2.wedding.deposit).toBe(12000);
    expect(putData.catalog.floor2.internal.dailyRate).toBe(18000);
    expect(putData.catalog.floor2.internal.deposit).toBe(9000);
    expect(putData.catalog.hybridLearning.seminar.dailyRate).toBe(9500);
    expect(putData.catalog.hybridLearning.seminar.deposit).toBe(4750);

    // Public API reflects updates immediately
    const pubData = (await (await publicRoomFeesGET()).json()) as any;
    expect(pubData.catalog.floor2.seminar.dailyRate).toBe(18000);
    expect(pubData.catalog.floor2.seminar.deposit).toBe(9000);

    // Superadmin reads catalog + defaults, then resets
    const getRes = await adminRoomFeesGET(makeAdminReq('GET', { token: superadminToken }));
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as any;
    expect(getData.catalog.floor2.seminar.dailyRate).toBe(18000);
    expect(getData.defaults.floor2.seminar.dailyRate).toBe(15000);

    const delRes = await adminRoomFeesDELETE(makeAdminReq('DELETE', { token: superadminToken }));
    expect(delRes.status).toBe(200);
    const delData = (await delRes.json()) as any;
    expect(delData.catalog.floor2.seminar.dailyRate).toBe(15000);
    expect(delData.catalog.floor2.seminar.deposit).toBe(7500);
  });

  it('29.4 rejects invalid room IDs, internal type overrides, and out-of-range prices', async () => {
    const adminToken = await createSessionToken({
      adminId: 'admin_user',
      username: 'admin_user',
      displayName: 'ผู้ดูแลระบบ',
      role: 'admin',
    });

    const badPayloads = [
      { rooms: allRoomFeesPayload({ floor2: { seminar: -1 } }) },
      { rooms: allRoomFeesPayload({ floor2: { seminar: 1_000_001 } }) },
      { rooms: allRoomFeesPayload({ floor2: { wedding: 20000.5 } }) },
      { rooms: { ...allRoomFeesPayload(), unknown_room: { seminar: 1000, wedding: 2000 } } },
      { rooms: { floor2: { seminar: 15000, wedding: 20000, internal: 500 } } },
    ];

    for (const body of badPayloads) {
      const res = await adminRoomFeesPUT(makeAdminReq('PUT', { token: adminToken, body }));
      expect(res.status).toBe(400);
    }
  });

  it('29.5 applies updated room fees to new single/multi-day bookings and meeting-type updates without altering older bookings', async () => {
    // 1. Existing booking at default rate (full day > 4h: floor2 seminar 15,000 / deposit 7,500)
    const { booking: oldBooking } = await createBookingAtomic(db, bookingPayload({ ends_at: nine + 8 * H }));
    expect(oldBooking.room_fee_thb).toBe(15000);
    expect(oldBooking.deposit_thb).toBe(7500);

    // 2. Admin overrides floor2 rates
    const adminToken = await createSessionToken({
      adminId: 'admin_user',
      username: 'admin_user',
      displayName: 'ผู้ดูแลระบบ',
      role: 'admin',
    });
    const putRes = await adminRoomFeesPUT(
      makeAdminReq('PUT', {
        token: adminToken,
        body: {
          rooms: allRoomFeesPayload({
            floor2: { seminar: 22000, wedding: 28000 },
          }),
        },
      })
    );
    expect(putRes.status).toBe(200);

    // 3. New single-day full-day booking uses updated seminar rate (22,000 / deposit 11,000)
    const { booking: newSingle } = await createBookingAtomic(
      db,
      bookingPayload({
        starts_at: nine + 2 * DAY,
        ends_at: nine + 2 * DAY + 8 * H,
      })
    );
    expect(newSingle.room_fee_thb).toBe(22000);
    expect(newSingle.deposit_thb).toBe(11000);

    // 4. New multi-day full-day booking uses updated seminar rate per day and deposit once on day 1
    const { booking: newMulti } = await createBookingAtomic(
      db,
      bookingPayload({
        starts_at: nine + 5 * DAY,
        ends_at: nine + 5 * DAY + 8 * H,
        days: 2,
      })
    );
    expect(newMulti.room_fee_thb).toBe(22000);
    expect(newMulti.deposit_thb).toBe(11000);

    // 5. Admin changes pending full-day internal booking to wedding -> uses updated wedding rate (28,000 / deposit 14,000)
    const { booking: internalBooking } = await createBookingAtomic(
      db,
      bookingPayload({
        meeting_type: 'internal',
        starts_at: nine + 8 * DAY,
        ends_at: nine + 8 * DAY + 8 * H,
      })
    );
    expect(internalBooking.room_fee_thb).toBe(22000);
    const updated = await updateBookingMeetingType(db, internalBooking.id, 'wedding', 'admin_user');
    expect(updated.room_fee_thb).toBe(28000);
    expect(updated.deposit_thb).toBe(14000);

    // 6. Earlier booking remains untouched at 15,000 / 7,500
    const savedOld = await db
      .prepare('SELECT room_fee_thb, deposit_thb FROM bookings WHERE id = ?')
      .bind(oldBooking.id)
      .first<{ room_fee_thb: number; deposit_thb: number }>();
    expect(savedOld?.room_fee_thb).toBe(15000);
    expect(savedOld?.deposit_thb).toBe(7500);
  });

  it('29.5 allows custom per-room deposit (incl. 0) and rejects invalid deposits', async () => {
    const adminToken = await createSessionToken({
      adminId: 'admin_user',
      username: 'admin_user',
      displayName: 'ผู้ดูแลระบบ',
      role: 'admin',
    });

    const badNeg = await adminRoomFeesPUT(
      makeAdminReq('PUT', {
        token: adminToken,
        body: { rooms: { floor2: { seminar: { dailyRate: 15000, deposit: -1 }, wedding: { dailyRate: 20000, deposit: 5000 } } } },
      })
    );
    expect(badNeg.status).toBe(400);

    const badFloat = await adminRoomFeesPUT(
      makeAdminReq('PUT', {
        token: adminToken,
        body: { rooms: { floor2: { seminar: { dailyRate: 15000, deposit: 1234.5 }, wedding: { dailyRate: 20000, deposit: 5000 } } } },
      })
    );
    expect(badFloat.status).toBe(400);

    const putRes = await adminRoomFeesPUT(
      makeAdminReq('PUT', {
        token: adminToken,
        body: {
          rooms: {
            floor2: { seminar: { dailyRate: 16000, deposit: 3000 }, wedding: { dailyRate: 22000, deposit: 0 } },
          },
        },
      })
    );
    expect(putRes.status).toBe(200);
    const data = (await putRes.json()) as any;
    expect(data.catalog.floor2.seminar.dailyRate).toBe(16000);
    expect(data.catalog.floor2.seminar.deposit).toBe(3000);
    expect(data.catalog.floor2.small_group.dailyRate).toBe(16000);
    expect(data.catalog.floor2.small_group.deposit).toBe(3000);
    expect(data.catalog.floor2.wedding.dailyRate).toBe(22000);
    expect(data.catalog.floor2.wedding.deposit).toBe(0);
    expect(data.catalog.floor2.internal.deposit).toBe(3000);

    const { booking } = await createBookingAtomic(
      db,
      bookingPayload({ room_id: 'floor2', meeting_type: 'seminar', ends_at: nine + 8 * H })
    );
    expect(booking.room_fee_thb).toBe(16000);
    expect(booking.deposit_thb).toBe(3000);
  });
});
