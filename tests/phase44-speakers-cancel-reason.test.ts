import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic, updateBookingStatus, updatePendingBooking } from '../lib/booking-service';
import { isOverOrdered, formatFoodAudience, peopleTotal, headcountText } from '../lib/booking-extras';
import { POST as selfCancel } from '../app/api/bookings/self-cancel/route';
import { CreateBookingPayload, FoodAudience, getRoomCapacity } from '../lib/types';

const DAY = 86400;
const at = (days: number) => Math.floor((Date.now() / 1000 + 7 * 3600) / DAY + days) * DAY + 2 * 3600;

describe('Phase 44: speakers, multi-group food audience, required cancel reason', () => {
  let db: D1Database;
  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
    setTestDatabase(db);
  });

  const payload = (over: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(), room_id: 'floor7', activity_name: 'ทดสอบ', coordinator_name: 'สมชาย',
    coordinator_phone: '0812345678', meeting_type: 'seminar', attendees_count: 50, staff_count: 5,
    table_layout: 'classroom', vvip_seats: 0, vip_seats: 0, starts_at: at(10), ends_at: at(10) + 3 * 3600, items: [], ...over,
  });
  const extras = (lunch: FoodAudience, speaker_count = 3) => ({
    attendees_count: 50,
    staff_count: 5,
    items: [{ item_code: 'boxed' }],
    extra_details: JSON.stringify({ speaker_count, food_audience: { lunch } }),
  });

  it('labels and counts several groups, and still reads single-group bookings', () => {
    expect(formatFoodAudience(extras(['organizers', 'speakers']))).toBe('อาหารกลางวัน: ผู้จัดงาน + วิทยากร (5 คน)');
    expect(formatFoodAudience(extras('speakers'))).toBe('อาหารกลางวัน: เฉพาะวิทยากร (3 คน)');
    expect(formatFoodAudience(extras('all'))).toBe('อาหารกลางวัน: ทั้งหมด (55 คน)');
    expect(formatFoodAudience(extras('organizers', 0))).toBe('อาหารกลางวัน: เฉพาะผู้จัดงาน (5 คน)');
    expect(formatFoodAudience(extras('organizers'))).toBe('อาหารกลางวัน: เฉพาะผู้จัดงาน (ไม่รวมวิทยากร) (2 คน)');
    expect(formatFoodAudience(extras(['participants', 'organizers']))).toBe('อาหารกลางวัน: ผู้เข้าร่วมทั่วไป + ผู้จัดงาน (ไม่รวมวิทยากร) (52 คน)');
    expect(peopleTotal(extras('all'))).toBe(55);
    expect(formatFoodAudience(extras('participants'))).toBe('อาหารกลางวัน: เฉพาะผู้เข้าร่วมทั่วไป (50 คน)');
  });

  it('flags per-person quantities above the people served, and ignores tables', () => {
    expect(isOverOrdered('lunch', [['boxed', 61]], 60)).toBe(true);
    expect(isOverOrdered('lunch', [['boxed', 60], ['chinese_table', 99]], 60)).toBe(false);
    expect(isOverOrdered('snack', [['boxed', 99], ['tea1', 11]], 10)).toBe(true);
  });

  it('stores speakers and the group list, and keeps speakers inside the organizer count', async () => {
    const extra_details = { speaker_count: 3, food_audience: { lunch: ['organizers', 'speakers'] as FoodAudience } };
    const { booking } = await createBookingAtomic(db, payload({ extra_details }));
    const row = await db.prepare('SELECT extra_details FROM bookings WHERE id = ?').bind(booking.id).first<{ extra_details: string }>();
    expect(JSON.parse(row!.extra_details)).toMatchObject(extra_details);

    const slot = { starts_at: at(20), ends_at: at(20) + 3 * 3600 };
    const over = payload({ attendees_count: getRoomCapacity('floor7') - 4, ...slot });
    await expect(createBookingAtomic(db, over)).rejects.toThrow('เกินความจุ');
    const tooMany = payload({ attendees_count: 5, extra_details: { speaker_count: 6 }, ...slot });
    await expect(createBookingAtomic(db, tooMany)).rejects.toThrow('ต้องไม่เกินจำนวนผู้จัดงาน');
    await createBookingAtomic(db, payload({ attendees_count: getRoomCapacity('floor7') - 5, extra_details: { speaker_count: 3 }, ...slot }));
    for (const bad of [['speakers', 'speakers'], [], ['vip']]) {
      await expect(
        createBookingAtomic(db, payload({ extra_details: { food_audience: { lunch: bad as never } } }))
      ).rejects.toThrow('กลุ่มผู้รับอาหาร');
    }
  });

  it('refuses to cancel without a reason, for admins and bookers', async () => {
    const { booking } = await createBookingAtomic(db, payload());
    for (const reason of [undefined, '   ']) {
      await expect(updateBookingStatus(db, booking.id, 'pending', 'cancelled', 'admin', reason)).rejects.toThrow('เหตุผล');
    }
    const res = await selfCancel(new NextRequest('http://localhost/api/bookings/self-cancel', {
      method: 'POST', body: JSON.stringify({ code: booking.booking_code, phone_last4: '5678', reason: ' ' }),
    }));
    expect(res.status).toBe(400);
    const row = await db.prepare('SELECT status FROM bookings WHERE id = ?').bind(booking.id).first<{ status: string }>();
    expect(row!.status).toBe('pending');
  });

  it('lets an admin edit speakers and meal groups without touching any day\'s items', async () => {
    const menu = [[{ item_code: 'boxed', quantity: 8 }], [{ item_code: 'tea1', quantity: 5 }]];
    const { booking } = await createBookingAtomic(db, payload({ days: 2, items: menu[0], items_by_day: menu }));
    const rows = async () => (await db.prepare(
      'SELECT b.extra_details, b.total_price_thb, i.item_code, i.quantity FROM bookings b JOIN booking_items i ON i.booking_id = b.id ORDER BY b.day_index'
    ).all<{ extra_details: string | null; total_price_thb: number; item_code: string; quantity: number }>()).results!;
    const lastReason = async () => (await db.prepare(
      'SELECT reason FROM booking_status_history WHERE booking_id = ? ORDER BY rowid DESC LIMIT 1'
    ).bind(booking.id).first<{ reason: string }>())!.reason;
    const edit = (over: Record<string, unknown> = {}) => {
      const { request_key, items, days, items_by_day, ...base } = payload();
      return updatePendingBooking(db, booking.id, { ...base, ...over }, 'admin', { allowApproved: true });
    };
    const before = await rows();

    // Older booking with no extra_details: "all" is not a change, speakers and a narrower group are
    await edit({ speaker_count: 3, food_audience: { lunch: ['organizers', 'speakers'], snack: 'all' } });
    let after = await rows();
    for (const r of after) {
      expect(JSON.parse(r.extra_details!)).toEqual({ speaker_count: 3, food_audience: { lunch: ['organizers', 'speakers'] } });
    }
    expect(after.map(({ extra_details, ...r }) => r)).toEqual(before.map(({ extra_details, ...r }) => r));
    expect(await lastReason()).toContain('วิทยากร: 0 → 3');
    expect(await lastReason()).toContain('ผู้รับอาหารกลางวัน: ทั้งหมด → ผู้จัดงาน + วิทยากร');
    expect(await lastReason()).not.toContain('ตามรายการใหม่');

    // Omitted fields keep what is stored
    await edit();
    expect((await rows())[0].extra_details).toBe(after[0].extra_details);

    // Capacity follows the new speaker count, and zero removes the field
    const capacity = getRoomCapacity('floor7');
    await edit({ attendees_count: capacity - 5, speaker_count: 0, food_audience: { lunch: 'all' } });
    after = await rows();
    expect(JSON.parse(after[0].extra_details!)).toEqual({ food_audience: { lunch: 'all' } });
    await edit({ attendees_count: capacity - 5, speaker_count: 1 });
    await expect(edit({ attendees_count: capacity - 4 })).rejects.toThrow('เกินความจุ');
    await expect(edit({ attendees_count: 2, speaker_count: 6 })).rejects.toThrow('ต้องไม่เกินจำนวนผู้จัดงาน');

    await expect(edit({ speaker_count: -1 })).rejects.toThrow('จำนวนวิทยากร');
    await expect(edit({ food_audience: { lunch: ['vip'] } })).rejects.toThrow('กลุ่มผู้รับอาหาร');
  });
});

describe('phase44 headcount wording', () => {
  it('spells out the groups behind the total', () => {
    const b = { attendees_count: 50, staff_count: 5, extra_details: JSON.stringify({ speaker_count: 2 }) };
    expect(headcountText(b)).toBe('รวม 55 คน (ผู้เข้าร่วม 50 + ผู้จัดงาน (ไม่รวมวิทยากร) 3 + วิทยากร 2)');
  });
});
