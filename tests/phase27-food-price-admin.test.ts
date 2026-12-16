import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { GET as publicFoodGET } from '../app/api/food-catalog/route';
import {
  GET as adminFoodGET,
  PUT as adminFoodPUT,
  DELETE as adminFoodDELETE,
} from '../app/api/admin/food-catalog/route';
import { createBookingAtomic } from '../lib/booking-service';
import { CreateBookingPayload, FOOD_CATALOG } from '../lib/types';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;
const DAY = 86400;

function allFoodItemsPayload(overrides: Record<string, { name?: string; unitPrice?: number }> = {}) {
  const items: Record<string, { name: string; unitPrice: number }> = {};
  for (const [code, base] of Object.entries(FOOD_CATALOG)) {
    items[code] = {
      name: overrides[code]?.name ?? base.name,
      unitPrice: overrides[code]?.unitPrice ?? base.unitPrice,
    };
  }
  return items;
}

describe('Phase 27: admin & superadmin food price & name management', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const makeAdminReq = (
    method: 'GET' | 'PUT' | 'DELETE',
    opts: { token?: string; body?: unknown } = {}
  ) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (opts.token) headers.cookie = `admin_session=${opts.token}`;
    return new NextRequest('http://localhost:3000/api/admin/food-catalog', {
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

  it('27.1 GET /api/food-catalog returns default catalog when no overrides exist', async () => {
    const res = await publicFoodGET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.catalog.buffet150.unitPrice).toBe(150);
    expect(data.catalog.buffet150.name).toBe(FOOD_CATALOG.buffet150.name);
  });

  it('27.2 rejects unauthenticated (401) and staff (403) requests on /api/admin/food-catalog', async () => {
    expect((await adminFoodGET(makeAdminReq('GET'))).status).toBe(401);
    expect((await adminFoodPUT(makeAdminReq('PUT', { body: { items: allFoodItemsPayload() } }))).status).toBe(401);
    expect((await adminFoodDELETE(makeAdminReq('DELETE'))).status).toBe(401);

    const staffToken = await createSessionToken({
      adminId: 'staff_user',
      username: 'staff_user',
      displayName: 'ฝ่ายอาหาร',
      role: 'staff',
    });

    expect((await adminFoodGET(makeAdminReq('GET', { token: staffToken }))).status).toBe(403);
    expect(
      (await adminFoodPUT(makeAdminReq('PUT', { token: staffToken, body: { items: allFoodItemsPayload() } }))).status
    ).toBe(403);
    expect((await adminFoodDELETE(makeAdminReq('DELETE', { token: staffToken }))).status).toBe(403);
  });

  it('27.3 allows both admin and superadmin to update and reset food prices & names', async () => {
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

    // Admin updates buffet150 price + name
    const putRes = await adminFoodPUT(
      makeAdminReq('PUT', {
        token: adminToken,
        body: {
          items: allFoodItemsPayload({
            buffet150: { name: 'บุฟเฟ่ต์ 180 (ปรับเมนูใหม่)', unitPrice: 180 },
            tea1: { unitPrice: 55 },
          }),
        },
      })
    );
    expect(putRes.status).toBe(200);
    const putData = (await putRes.json()) as any;
    expect(putData.catalog.buffet150.unitPrice).toBe(180);
    expect(putData.catalog.buffet150.name).toBe('บุฟเฟ่ต์ 180 (ปรับเมนูใหม่)');
    expect(putData.catalog.tea1.unitPrice).toBe(55);

    // Public catalog reflects changes immediately
    const pubData = (await (await publicFoodGET()).json()) as any;
    expect(pubData.catalog.buffet150.unitPrice).toBe(180);
    expect(pubData.catalog.buffet150.name).toBe('บุฟเฟ่ต์ 180 (ปรับเมนูใหม่)');

    // Superadmin can read and reset to defaults
    const getRes = await adminFoodGET(makeAdminReq('GET', { token: superadminToken }));
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as any;
    expect(getData.catalog.buffet150.unitPrice).toBe(180);
    expect(getData.defaults.buffet150.unitPrice).toBe(150);

    const delRes = await adminFoodDELETE(makeAdminReq('DELETE', { token: superadminToken }));
    expect(delRes.status).toBe(200);
    const delData = (await delRes.json()) as any;
    expect(delData.catalog.buffet150.unitPrice).toBe(150);
    expect(delData.catalog.buffet150.name).toBe(FOOD_CATALOG.buffet150.name);
  });

  it('27.4 rejects invalid prices, empty names, and unknown codes', async () => {
    const adminToken = await createSessionToken({
      adminId: 'admin_user',
      username: 'admin_user',
      displayName: 'ผู้ดูแลระบบ',
      role: 'admin',
    });

    const badPayloads = [
      { items: allFoodItemsPayload({ buffet150: { unitPrice: -1 } }) },
      { items: allFoodItemsPayload({ buffet150: { unitPrice: 100_001 } }) },
      { items: allFoodItemsPayload({ buffet150: { unitPrice: 150.5 } }) },
      { items: allFoodItemsPayload({ buffet150: { name: '   ' } }) },
      { items: { ...allFoodItemsPayload(), unknown_item: { name: 'x', unitPrice: 10 } } },
    ];

    for (const body of badPayloads) {
      const res = await adminFoodPUT(makeAdminReq('PUT', { token: adminToken, body }));
      expect(res.status).toBe(400);
    }
  });

  it('27.5 new bookings use updated prices & names while earlier bookings keep original prices', async () => {
    // 1. Booking A at default price (150 * 20 = 3,000)
    const { booking: bookingA } = await createBookingAtomic(
      db,
      bookingPayload({
        items: [{ item_code: 'buffet150', quantity: 20 }],
      })
    );
    expect(bookingA.total_price_thb).toBe(3000);

    // 2. Admin updates price to 180 and name
    const adminToken = await createSessionToken({
      adminId: 'admin_user',
      username: 'admin_user',
      displayName: 'ผู้ดูแลระบบ',
      role: 'admin',
    });
    const putRes = await adminFoodPUT(
      makeAdminReq('PUT', {
        token: adminToken,
        body: {
          items: allFoodItemsPayload({
            buffet150: { name: 'บุฟเฟ่ต์ 180', unitPrice: 180 },
            tea1: { unitPrice: 65 },
          }),
        },
      })
    );
    expect(putRes.status).toBe(200);

    // 3. Booking B (multi-day on different dates) uses new prices (180*20 + 65*20 = 4,900/day)
    const { booking: bookingB } = await createBookingAtomic(
      db,
      bookingPayload({
        starts_at: nine + 3 * DAY,
        ends_at: nine + 3 * DAY + 3 * H,
        days: 2,
        items: [
          { item_code: 'buffet150', quantity: 20 },
          { item_code: 'tea1', quantity: 20 },
        ],
      })
    );
    expect(bookingB.total_price_thb).toBe(180 * 20 + 65 * 20);

    const itemsB = (
      await db
        .prepare('SELECT item_code, item_name, unit_price, subtotal FROM booking_items WHERE booking_id = ?')
        .bind(bookingB.id)
        .all<any>()
    ).results ?? [];
    expect(itemsB.find((i) => i.item_code === 'buffet150')?.item_name).toBe('บุฟเฟ่ต์ 180');
    expect(itemsB.find((i) => i.item_code === 'buffet150')?.unit_price).toBe(180);

    // 4. Booking A remains untouched at 150 / 3,000
    const rowA = await db
      .prepare('SELECT total_price_thb FROM bookings WHERE id = ?')
      .bind(bookingA.id)
      .first<{ total_price_thb: number }>();
    const itemsA = (
      await db
        .prepare('SELECT item_name, unit_price, subtotal FROM booking_items WHERE booking_id = ?')
        .bind(bookingA.id)
        .all<any>()
    ).results ?? [];
    expect(rowA?.total_price_thb).toBe(3000);
    expect(itemsA[0].unit_price).toBe(150);
    expect(itemsA[0].item_name).toBe(FOOD_CATALOG.buffet150.name);
  });
});
