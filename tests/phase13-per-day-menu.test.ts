import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { POST } from '../app/api/bookings/route';
import { createBookingAtomic, ValidationError } from '../lib/booking-service';
import { attachGroupMenus, formatCateringText, groupFoodTotal, BookingWithDetails } from '../lib/line-service';
import { menusDiffer, DayMenu } from '../lib/day-menu';
import { CreateBookingPayload, FOOD_CATALOG } from '../lib/types';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

const lunchSet = FOOD_CATALOG['lunch_set'].unitPrice; // 150
const buffet200 = FOOD_CATALOG['buffet200'].unitPrice; // 200
const tea1 = FOOD_CATALOG['tea1'].unitPrice; // 50

describe('Phase 13: per-day food menus on multi-day bookings', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'อบรมหลายวัน',
    coordinator_name: 'ผู้ประสานงาน',
    organization_name: 'หน่วยงานทดสอบ', accept_terms: true,
    coordinator_phone: '0891234567',
    coordinator_email: 'coord@example.com',
    meeting_type: 'seminar',
    attendees_count: 60,
    staff_count: 0,
    table_layout: 'classroom',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    days: 3,
    items: [],
    ...o,
  });

  const dayRows = async () =>
    (await db.prepare('SELECT * FROM bookings ORDER BY day_index').all<any>()).results ?? [];
  const itemsOf = async (bookingId: string) =>
    (await db.prepare('SELECT item_code, quantity, unit_price, subtotal FROM booking_items WHERE booking_id = ?').bind(bookingId).all<any>()).results ?? [];

  const perDayPayload = () =>
    payload({
      items_by_day: [
        [{ item_code: 'lunch_set', quantity: 10 }], // day 1: 10 x 150
        [{ item_code: 'buffet200', quantity: 5 }, { item_code: 'tea1', quantity: 2 }], // day 2: 5 x 200 + 2 x 50
        [], // day 3: no food
      ],
    });

  it('13.1 stores each day with its own items and own total', async () => {
    await createBookingAtomic(db, perDayPayload());
    const rows = await dayRows();
    expect(rows.map((r) => r.total_price_thb)).toEqual([10 * lunchSet, 5 * buffet200 + 2 * tea1, 0]);

    expect((await itemsOf(rows[0].id)).map((i) => [i.item_code, i.quantity])).toEqual([['lunch_set', 10]]);
    const day2 = await itemsOf(rows[1].id);
    expect(day2).toHaveLength(2);
    expect(day2.find((i) => i.item_code === 'buffet200')?.quantity).toBe(5);
    expect(await itemsOf(rows[2].id)).toHaveLength(0);
  });

  it('13.2 prices come from the catalog by menu (same menu => same price, different menu => different price)', async () => {
    // a client-supplied price must be ignored
    const sneaky: any = { item_code: 'lunch_set', quantity: 1, unit_price: 1, subtotal: 1 };
    await createBookingAtomic(db, payload({ days: 2, items_by_day: [[sneaky], [{ item_code: 'buffet200', quantity: 1 }]] }));
    const rows = await dayRows();
    expect(rows[0].total_price_thb).toBe(lunchSet);
    expect(rows[1].total_price_thb).toBe(buffet200);
    expect(rows[0].total_price_thb).not.toBe(rows[1].total_price_thb);
    expect((await itemsOf(rows[0].id))[0].unit_price).toBe(lunchSet);
  });

  it('13.3 without items_by_day the shared items are repeated every day (unchanged behaviour)', async () => {
    await createBookingAtomic(db, payload({ items: [{ item_code: 'lunch_set', quantity: 10 }] }));
    const rows = await dayRows();
    expect(rows.map((r) => r.total_price_thb)).toEqual([1500, 1500, 1500]);
    for (const r of rows) expect(await itemsOf(r.id)).toHaveLength(1);
  });

  it('13.4 rejects a per-day list whose length differs from days, and for single-day bookings', async () => {
    await expect(
      createBookingAtomic(db, payload({ days: 3, items_by_day: [[], []] }))
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createBookingAtomic(db, payload({ days: 1, items_by_day: [[{ item_code: 'lunch_set', quantity: 1 }]] }))
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await dayRows()).toHaveLength(0);
  });

  it('13.5 rejects unknown item codes and non-positive quantities inside any day', async () => {
    await expect(
      createBookingAtomic(db, payload({ days: 2, items_by_day: [[], [{ item_code: 'nope', quantity: 1 }]] }))
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createBookingAtomic(db, payload({ days: 2, items_by_day: [[{ item_code: 'lunch_set', quantity: 0 }], []] }))
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await dayRows()).toHaveLength(0);
  });

  it('13.6 POST returns the group food total = sum of every day', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(perDayPayload()),
      })
    );
    const data: any = await res.json();
    expect(res.status).toBe(200);
    expect(data.booking.group_food_total_thb).toBe(10 * lunchSet + (5 * buffet200 + 2 * tea1));
    // day-1 amount alone would be wrong for the group
    expect(data.booking.total_price_thb).toBe(10 * lunchSet);
  });

  it('13.7 attachGroupMenus + formatters: different menus => per-day lines and summed total', async () => {
    const { booking } = await createBookingAtomic(db, perDayPayload());
    const b: BookingWithDetails = { ...(booking as any) };
    await attachGroupMenus(db, b);

    expect(b.day_menus).toHaveLength(3);
    expect(b.group_food_total_thb).toBe(10 * lunchSet + 5 * buffet200 + 2 * tea1);
    expect(groupFoodTotal(b)).toBe(b.group_food_total_thb);

    const text = formatCateringText(b);
    expect(text).toContain('วันที่ 1:');
    expect(text).toContain('วันที่ 2:');
    expect(text).toContain('วันที่ 3: ไม่มีอาหาร/เครื่องดื่ม');
  });

  it('13.8 identical menus keep the compact "ต่อวัน × N วัน" text and the same total as before', async () => {
    const { booking } = await createBookingAtomic(db, payload({ items: [{ item_code: 'lunch_set', quantity: 10 }] }));
    const b: BookingWithDetails = { ...(booking as any) };
    // item_name is needed by the formatter
    b.items = (await db.prepare('SELECT item_code, item_name, quantity, subtotal FROM booking_items WHERE booking_id = ?').bind(booking.id).all<any>()).results as any;
    await attachGroupMenus(db, b);

    expect(menusDiffer(b.day_menus)).toBe(false);
    expect(formatCateringText(b)).toContain('ต่อวัน × 3 วัน');
    expect(groupFoodTotal(b)).toBe(3 * 10 * lunchSet);
  });

  it('13.9 attachGroupMenus is a no-op for single-day bookings; legacy groupFoodTotal = day-1 x days', async () => {
    const { booking } = await createBookingAtomic(db, payload({ days: 1, items: [{ item_code: 'lunch_set', quantity: 2 }] }));
    const b: BookingWithDetails = { ...(booking as any) };
    await attachGroupMenus(db, b);
    expect(b.day_menus).toBeUndefined();
    expect(groupFoodTotal(b)).toBe(2 * lunchSet);
    expect(groupFoodTotal({ total_price_thb: 1500, days_total: 3 })).toBe(4500);
  });

  it('13.10 menusDiffer compares codes and quantities, ignoring order', () => {
    const m = (day: number, items: [string, number][]): DayMenu => ({
      day_index: day,
      total_price_thb: 0,
      items: items.map(([item_code, quantity]) => ({ item_code, item_name: item_code, quantity, subtotal: 0 })),
    });
    expect(menusDiffer(undefined)).toBe(false);
    expect(menusDiffer([m(1, [['a', 1]])])).toBe(false);
    expect(menusDiffer([m(1, [['a', 1], ['b', 2]]), m(2, [['b', 2], ['a', 1]])])).toBe(false);
    expect(menusDiffer([m(1, [['a', 1]]), m(2, [['a', 2]])])).toBe(true);
    expect(menusDiffer([m(1, [['a', 1]]), m(2, [])])).toBe(true);
  });
});
