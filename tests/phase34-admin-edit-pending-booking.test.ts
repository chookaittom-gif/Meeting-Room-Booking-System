import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import {
  createBookingAtomic,
  updatePendingBooking,
  updateBookingStatus,
  BookingConflictError,
  StatusTransitionError,
  type UpdatePendingBookingPayload,
} from '../lib/booking-service';
import { PATCH } from '../app/api/admin/bookings/[id]/route';
import { CreateBookingPayload, ROOM_FEE_CATALOG, FOOD_CATALOG } from '../lib/types';

// Helper: UTC epoch for a Bangkok local time on (today + offsetDays)
function bkkEpoch(offsetDays: number, hour: number, minute = 0): number {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  d.setUTCHours(hour - 7, minute, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

describe('Phase 34: Admin & Superadmin edit pending booking', () => {
  let db: D1Database;
  let superToken: string;
  let adminToken: string;
  let staffToken: string;

  const basePayload = (offsetDays: number, overrides: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'ประชุมเดิม',
    project_name: 'โครงการเดิม',
    organization_name: 'หน่วยงานเดิม',
    coordinator_name: 'สมชาย',
    coordinator_phone: '0812345678',
    meeting_type: 'seminar',
    attendees_count: 15,
    staff_count: 2,
    table_layout: 'classroom',
    vvip_seats: 0,
    vip_seats: 0,
    items: [{ item_code: 'water350', quantity: 10 }],
    starts_at: bkkEpoch(offsetDays, 9, 0),
    ends_at: bkkEpoch(offsetDays, 12, 0),
    ...overrides,
  });

  const patchReq = (id: string, body: unknown, token?: string) =>
    PATCH(
      new NextRequest(`http://localhost:3000/api/admin/bookings/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { cookie: `admin_session=${token}` } : {}),
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id }) }
    );

  beforeEach(async () => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
    setTestDatabase(db);
    superToken = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'ชูเกียรติ', role: 'superadmin' });
    adminToken = await createSessionToken({ adminId: 'a2', username: 'admin2', displayName: 'ผู้ดูแล', role: 'admin' });
    staffToken = await createSessionToken({ adminId: 'a3', username: 'staff3', displayName: 'เจ้าหน้าที่', role: 'staff' });
  });

  it('34.1 updates room, time, headcount, org, and break items and recomputes prices', async () => {
    const { booking } = await createBookingAtomic(db, basePayload(5));

    const edit: UpdatePendingBookingPayload = {
      room_id: 'aviation4',
      meeting_type: 'seminar',
      starts_at: bkkEpoch(5, 8, 0),
      ends_at: bkkEpoch(5, 12, 0),
      activity_name: 'ประชุม สสส.ลำปาง',
      project_name: 'โครงการใหม่',
      organization_name: 'สสส.ลำปาง',
      coordinator_name: 'สุดา ใจดี',
      coordinator_phone: '089-123-4567',
      coordinator_email: 'suda@example.org',
      attendees_count: 25,
      staff_count: 3,
      table_layout: 'boardroom',
      equipment_needed: JSON.stringify({ items: ['โปรเจ็คเตอร์'], other: '', notes: 'ทดสอบ' }),
      items: [{ item_code: 'tea1', quantity: 25 }],
    };

    const result = await updatePendingBooking(db, booking.id, edit, 'a2');
    const expectedRoomFee = ROOM_FEE_CATALOG.aviation4.seminar.halfDayRate;
    const expectedDeposit = ROOM_FEE_CATALOG.aviation4.seminar.deposit;
    const expectedFood = FOOD_CATALOG.tea1.unitPrice * 25;

    expect(result.room_fee_thb).toBe(expectedRoomFee);
    expect(result.deposit_thb).toBe(expectedDeposit);
    expect(result.total_price_thb).toBe(expectedFood);

    const row = await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(booking.id).first<any>();
    expect(row.room_id).toBe('aviation4');
    expect(row.organization_name).toBe('สสส.ลำปาง');
    expect(row.attendees_count).toBe(25);
    expect(row.coordinator_phone).toBe('0891234567');
    expect(row.table_layout).toBe('boardroom');
    expect(row.total_price_thb).toBe(expectedFood);
    expect(row.room_fee_thb).toBe(expectedRoomFee);
    expect(row.deposit_thb).toBe(expectedDeposit);

    const items = (await db.prepare('SELECT * FROM booking_items WHERE booking_id = ?').bind(booking.id).all<any>()).results;
    expect(items).toHaveLength(1);
    expect(items[0].item_code).toBe('tea1');
    expect(items[0].quantity).toBe(25);
    expect(items[0].subtotal).toBe(expectedFood);

    // Audit history logged, no LINE queue row created on edit
    const hist = (await db.prepare('SELECT * FROM booking_status_history WHERE booking_id = ? ORDER BY changed_at DESC').bind(booking.id).all<any>()).results;
    expect(hist.some((h) => h.from_status === 'pending' && h.to_status === 'pending' && String(h.reason).includes('แก้ไขข้อมูลใบจอง'))).toBe(true);
    const lineQueue = await db.prepare('SELECT COUNT(*) AS c FROM line_notifications WHERE booking_id = ?').bind(booking.id).first<{ c: number }>();
    expect(lineQueue?.c).toBe(0);

    // Approve preserves updated values and queues LINE notification
    await updateBookingStatus(db, booking.id, 'pending', 'approved', 'a1');
    const afterApprove = await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(booking.id).first<any>();
    expect(afterApprove.status).toBe('approved');
    expect(afterApprove.room_id).toBe('aviation4');
    expect(afterApprove.organization_name).toBe('สสส.ลำปาง');
    expect(afterApprove.total_price_thb).toBe(expectedFood);
    const lineQueueAfter = await db.prepare('SELECT COUNT(*) AS c FROM line_notifications WHERE booking_id = ?').bind(booking.id).first<{ c: number }>();
    expect(lineQueueAfter?.c).toBe(1);
  });

  it('34.2 allows self-overlapping time shift but rejects conflict with another booking', async () => {
    const { booking: b1 } = await createBookingAtomic(db, basePayload(6, {
      starts_at: bkkEpoch(6, 9, 0),
      ends_at: bkkEpoch(6, 12, 0),
    }));
    const { booking: b2 } = await createBookingAtomic(db, basePayload(6, {
      starts_at: bkkEpoch(6, 13, 0),
      ends_at: bkkEpoch(6, 16, 0),
    }));

    // Shift b1 within/overlapping its own old slot -> OK
    await expect(
      updatePendingBooking(db, b1.id, {
        room_id: b1.room_id,
        meeting_type: b1.meeting_type,
        starts_at: bkkEpoch(6, 8, 0),
        ends_at: bkkEpoch(6, 12, 0),
        activity_name: b1.activity_name,
        coordinator_name: b1.coordinator_name,
        coordinator_phone: b1.coordinator_phone,
        attendees_count: b1.attendees_count,
        staff_count: b1.staff_count,
        table_layout: b1.table_layout,
        items: [],
      }, 'a1')
    ).resolves.toMatchObject({ leadId: b1.id });

    // Shift b1 into b2's window -> Conflict and b1 remains unchanged
    await expect(
      updatePendingBooking(db, b1.id, {
        room_id: b1.room_id,
        meeting_type: b1.meeting_type,
        starts_at: bkkEpoch(6, 12, 0),
        ends_at: bkkEpoch(6, 15, 0),
        activity_name: 'ไม่ควรถูกบันทึก',
        coordinator_name: b1.coordinator_name,
        coordinator_phone: b1.coordinator_phone,
        attendees_count: b1.attendees_count,
        staff_count: b1.staff_count,
        table_layout: b1.table_layout,
        items: [],
      }, 'a1')
    ).rejects.toThrow(BookingConflictError);

    const check = await db.prepare('SELECT activity_name, starts_at FROM bookings WHERE id = ?').bind(b1.id).first<any>();
    expect(check.activity_name).toBe('ประชุมเดิม');
    expect(check.starts_at).toBe(bkkEpoch(6, 8, 0));
    expect(b2.id).toBeTruthy();
  });

  it('34.3 locks non-pending bookings from editing', async () => {
    const { booking } = await createBookingAtomic(db, basePayload(7));
    await updateBookingStatus(db, booking.id, 'pending', 'approved', 'a1');

    await expect(
      updatePendingBooking(db, booking.id, {
        room_id: booking.room_id,
        meeting_type: booking.meeting_type,
        starts_at: booking.starts_at,
        ends_at: booking.ends_at,
        activity_name: 'แก้หลังอนุมัติ',
        coordinator_name: booking.coordinator_name,
        coordinator_phone: booking.coordinator_phone,
        attendees_count: booking.attendees_count,
        staff_count: booking.staff_count,
        table_layout: booking.table_layout,
      }, 'a1')
    ).rejects.toThrow(StatusTransitionError);
  });

  it('34.4 updates all days of a multi-day booking and keeps deposit on day 1 only', async () => {
    const { booking: lead } = await createBookingAtomic(db, basePayload(10, { days: 2 }));

    const result = await updatePendingBooking(db, lead.id, {
      room_id: 'floor7',
      meeting_type: 'seminar',
      starts_at: bkkEpoch(10, 8, 30),
      ends_at: bkkEpoch(10, 16, 30),
      activity_name: 'อบรม 2 วัน (แก้ไข)',
      organization_name: 'สสส.ลำปาง',
      coordinator_name: 'สมศรี',
      coordinator_phone: '0811112222',
      attendees_count: 50,
      staff_count: 5,
      table_layout: 'theater',
      items: [{ item_code: 'tea1', quantity: 50 }],
    }, 'a2');

    const rows = (await db.prepare('SELECT * FROM bookings WHERE id = ? OR booking_group_id = ? ORDER BY day_index ASC').bind(lead.id, lead.id).all<any>()).results;
    expect(rows).toHaveLength(2);
    expect(rows[0].room_id).toBe('floor7');
    expect(rows[1].room_id).toBe('floor7');
    expect(rows[0].deposit_thb).toBe(result.deposit_thb);
    expect(rows[1].deposit_thb).toBe(0);
    expect(rows[0].total_price_thb).toBe(FOOD_CATALOG.tea1.unitPrice * 50);
    expect(rows[1].total_price_thb).toBe(FOOD_CATALOG.tea1.unitPrice * 50);
  });

  it('34.5 PATCH route rejects unauthenticated (401) and staff (403), allows admin & superadmin (200)', async () => {
    const { booking } = await createBookingAtomic(db, basePayload(14));
    const body: UpdatePendingBookingPayload = {
      room_id: 'aviation4',
      meeting_type: 'seminar',
      starts_at: bkkEpoch(14, 8, 0),
      ends_at: bkkEpoch(14, 12, 0),
      activity_name: 'แก้ผ่าน API',
      organization_name: 'สสส.ลำปาง',
      coordinator_name: 'สมชาย',
      coordinator_phone: '0812345678',
      attendees_count: 25,
      staff_count: 0,
      table_layout: 'boardroom',
      items: [{ item_code: 'tea1', quantity: 25 }],
    };

    expect((await patchReq(booking.id, body)).status).toBe(401);
    expect((await patchReq(booking.id, body, staffToken)).status).toBe(403);

    const adminRes = await patchReq(booking.id, body, adminToken);
    expect(adminRes.status).toBe(200);
    const adminJson = (await adminRes.json()) as any;
    expect(adminJson.success).toBe(true);
    expect(adminJson.booking.organization_name).toBe('สสส.ลำปาง');
    expect(adminJson.booking.room_id).toBe('aviation4');
    expect(adminJson.booking.items[0].subtotal).toBe(FOOD_CATALOG.tea1.unitPrice * 25);

    const superRes = await patchReq(booking.id, { ...body, activity_name: 'แก้โดย Superadmin' }, superToken);
    expect(superRes.status).toBe(200);
    const superJson = (await superRes.json()) as any;
    expect(superJson.booking.activity_name).toBe('แก้โดย Superadmin');
  });

  it('34.6 returns 400 for non-string fields, duplicate items, >1 lunch, >1 snack set', async () => {
    const { booking } = await createBookingAtomic(db, basePayload(15));
    const valid: UpdatePendingBookingPayload = {
      room_id: 'floor2',
      meeting_type: 'seminar',
      starts_at: booking.starts_at,
      ends_at: booking.ends_at,
      activity_name: 'ทดสอบ validation',
      coordinator_name: 'สมชาย',
      coordinator_phone: '0812345678',
      attendees_count: 15,
      staff_count: 0,
      table_layout: 'classroom',
    };

    const badTypeRes = await patchReq(booking.id, { ...valid, activity_name: 12345 }, adminToken);
    expect(badTypeRes.status).toBe(400);

    const dupRes = await patchReq(
      booking.id,
      { ...valid, items: [{ item_code: 'tea1', quantity: 5 }, { item_code: 'tea1', quantity: 5 }] },
      adminToken
    );
    expect(dupRes.status).toBe(400);

    const twoLunchRes = await patchReq(
      booking.id,
      { ...valid, items: [{ item_code: 'lunch_set', quantity: 5 }, { item_code: 'boxed', quantity: 5 }] },
      adminToken
    );
    expect(twoLunchRes.status).toBe(400);

    const twoSnackRes = await patchReq(
      booking.id,
      { ...valid, items: [{ item_code: 'tea1', quantity: 5 }, { item_code: 'tea2', quantity: 5 }] },
      adminToken
    );
    expect(twoSnackRes.status).toBe(400);
  });

  it('34.7 preserves per-day menus when items is omitted and logs cleared setup_starts_at', async () => {
    const starts = bkkEpoch(20, 9, 0);
    const { booking: lead } = await createBookingAtomic(
      db,
      basePayload(20, {
        days: 2,
        starts_at: starts,
        ends_at: bkkEpoch(20, 12, 0),
        setup_starts_at: starts - 3600,
        items_by_day: [
          [{ item_code: 'tea1', quantity: 10 }],
          [{ item_code: 'tea2', quantity: 15 }],
        ],
      })
    );

    await updatePendingBooking(
      db,
      lead.id,
      {
        room_id: lead.room_id,
        meeting_type: lead.meeting_type,
        starts_at: bkkEpoch(20, 8, 30),
        ends_at: bkkEpoch(20, 12, 0),
        activity_name: 'แก้เฉพาะเวลาและหน่วยงาน',
        organization_name: 'สสส.ลำปาง',
        coordinator_name: lead.coordinator_name,
        coordinator_phone: lead.coordinator_phone,
        attendees_count: lead.attendees_count,
        staff_count: lead.staff_count,
        table_layout: lead.table_layout,
        // items omitted deliberately -> preserve day 1 & day 2 menus
      },
      'a2'
    );

    const rows = (
      await db
        .prepare('SELECT id, day_index, total_price_thb, setup_starts_at FROM bookings WHERE id = ? OR booking_group_id = ? ORDER BY day_index ASC')
        .bind(lead.id, lead.id)
        .all<any>()
    ).results;
    expect(rows[0].total_price_thb).toBe(FOOD_CATALOG.tea1.unitPrice * 10);
    expect(rows[1].total_price_thb).toBe(FOOD_CATALOG.tea2.unitPrice * 15);
    expect(rows[0].setup_starts_at).toBeNull();
    expect(rows[1].setup_starts_at).toBeNull();

    const day2Items = (
      await db.prepare('SELECT item_code, quantity FROM booking_items WHERE booking_id = ?').bind(rows[1].id).all<any>()
    ).results;
    expect(day2Items).toEqual([{ item_code: 'tea2', quantity: 15 }]);

    const hist = (
      await db.prepare('SELECT reason FROM booking_status_history WHERE booking_id = ? ORDER BY changed_at DESC').bind(lead.id).all<any>()
    ).results;
    expect(hist.some((h) => String(h.reason).includes('ล้างเวลาเข้าจัดเตรียมเดิม'))).toBe(true);
  });

  it('34.8 validates extra_details.diet against lunch headcount and clears diet when lunch is removed', async () => {
    const { booking } = await createBookingAtomic(
      db,
      basePayload(25, {
        attendees_count: 20,
        items: [{ item_code: 'lunch_set', quantity: 20 }],
        extra_details: { diet: { halal: 10 }, snack_times: { morning: '10:00' } },
      })
    );

    // Reducing lunch below dietTotal (10) -> rejected with 400
    const reduceRes = await patchReq(
      booking.id,
      {
        room_id: booking.room_id,
        meeting_type: booking.meeting_type,
        starts_at: booking.starts_at,
        ends_at: booking.ends_at,
        activity_name: booking.activity_name,
        coordinator_name: booking.coordinator_name,
        coordinator_phone: booking.coordinator_phone,
        attendees_count: 20,
        staff_count: 0,
        table_layout: booking.table_layout,
        items: [{ item_code: 'lunch_set', quantity: 5 }],
      },
      adminToken
    );
    expect(reduceRes.status).toBe(400);

    // Removing lunch completely -> clears diet while keeping snack_times and logs history
    const removeLunchRes = await patchReq(
      booking.id,
      {
        room_id: booking.room_id,
        meeting_type: booking.meeting_type,
        starts_at: booking.starts_at,
        ends_at: booking.ends_at,
        activity_name: booking.activity_name,
        coordinator_name: booking.coordinator_name,
        coordinator_phone: booking.coordinator_phone,
        attendees_count: 20,
        staff_count: 0,
        table_layout: booking.table_layout,
        items: [{ item_code: 'tea1', quantity: 20 }],
      },
      adminToken
    );
    expect(removeLunchRes.status).toBe(200);
    const row = await db.prepare('SELECT extra_details FROM bookings WHERE id = ?').bind(booking.id).first<any>();
    const parsed = JSON.parse(row.extra_details);
    expect(parsed.diet).toBeUndefined();
    expect(parsed.snack_times).toEqual({ morning: '10:00' });

    const hist = (
      await db.prepare('SELECT reason FROM booking_status_history WHERE booking_id = ? ORDER BY changed_at DESC').bind(booking.id).all<any>()
    ).results;
    expect(hist.some((h) => String(h.reason).includes('ล้างข้อมูลอาหารพิเศษ'))).toBe(true);
  });

  it('34.9 edits a 20-day pending booking staying within D1 limits (<=100 params/stmt, <=25 queries)', async () => {
    const { booking: lead } = await createBookingAtomic(db, basePayload(30, { days: 20 }));

    let maxParams = 0;
    let totalQueries = 0;
    const spyDb = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'prepare') {
          return (sql: string) => {
            const stmt = target.prepare(sql);
            return new Proxy(stmt, {
              get(sTarget, sProp, sReceiver) {
                if (sProp === 'bind') {
                  return (...args: any[]) => {
                    maxParams = Math.max(maxParams, args.length);
                    return sTarget.bind(...args);
                  };
                }
                if (sProp === 'all' || sProp === 'first' || sProp === 'run') {
                  return (...args: any[]) => {
                    totalQueries += 1;
                    return (sTarget as any)[sProp](...args);
                  };
                }
                return Reflect.get(sTarget, sProp, sReceiver);
              },
            });
          };
        }
        if (prop === 'batch') {
          return (stmts: D1PreparedStatement[]) => {
            totalQueries += stmts.length;
            return target.batch(stmts);
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    }) as D1Database;

    const result = await updatePendingBooking(
      spyDb,
      lead.id,
      {
        room_id: 'aviation4',
        meeting_type: 'seminar',
        starts_at: bkkEpoch(30, 8, 0),
        ends_at: bkkEpoch(30, 12, 0),
        activity_name: 'อบรม 20 วัน (แก้ไข)',
        organization_name: 'สสส.ลำปาง',
        coordinator_name: 'สมศรี',
        coordinator_phone: '0812345678',
        attendees_count: 25,
        staff_count: 0,
        table_layout: 'boardroom',
        items: [{ item_code: 'tea1', quantity: 25 }],
      },
      'a2'
    );

    expect(maxParams).toBeLessThanOrEqual(100);
    expect(totalQueries).toBeLessThanOrEqual(25);

    const rows = (
      await db.prepare('SELECT room_id, deposit_thb, total_price_thb FROM bookings WHERE id = ? OR booking_group_id = ? ORDER BY day_index ASC').bind(lead.id, lead.id).all<any>()
    ).results;
    expect(rows).toHaveLength(20);
    expect(rows.every((r) => r.room_id === 'aviation4' && r.total_price_thb === FOOD_CATALOG.tea1.unitPrice * 25)).toBe(true);
    expect(rows[0].deposit_thb).toBe(result.deposit_thb);
    expect(rows.slice(1).every((r) => r.deposit_thb === 0)).toBe(true);
  });
});
