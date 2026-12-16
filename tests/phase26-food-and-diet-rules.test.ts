import { describe, it, expect, beforeEach } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic, validateBookingPayload, ValidationError } from '../lib/booking-service';
import { formatDietSummary, formatLunchDietBreakdown, getDietTotal } from '../lib/booking-extras';
import {
  CreateBookingPayload,
  calculateLunchDietBreakdown,
  lunchHeadcountForItem,
} from '../lib/types';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

describe('Phase 26: diet auto-deduction and mutual-exclusion food rules', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'อบรมเชิงปฏิบัติการ',
    coordinator_name: 'ผู้ประสานงาน',
    coordinator_phone: '0891234567',
    organization_name: 'คณะพยาบาลศาสตร์',
    accept_terms: true,
    meeting_type: 'seminar',
    attendees_count: 100,
    staff_count: 0,
    table_layout: 'theater',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [],
    ...o,
  });

  it('26.1 lunchHeadcountForItem & calculateLunchDietBreakdown compute normal vs special/allergy counts accurately', () => {
    expect(lunchHeadcountForItem('lunch_set', 100)).toBe(100);
    expect(lunchHeadcountForItem('chinese_table', 10)).toBe(80);
    expect(lunchHeadcountForItem('food_booth', 2)).toBe(100);
    expect(lunchHeadcountForItem('tea1', 50)).toBe(0);

    // 100 people - 10 special/allergy = 90 normal + 10 special = 100
    expect(calculateLunchDietBreakdown(100, { halal: 4, vegetarian: 2, jay: 1, allergy: 3 })).toEqual({
      totalSpecial: 10,
      normalCount: 90,
      totalHeadcount: 100,
      exceeds: false,
    });

    // Chinese tables: 10 tables = 80 seats, 10 special => 70 normal + 10 special = 80
    expect(calculateLunchDietBreakdown(lunchHeadcountForItem('chinese_table', 10), { allergy: 10 })).toEqual({
      totalSpecial: 10,
      normalCount: 70,
      totalHeadcount: 80,
      exceeds: false,
    });

    // Food booths: 2 booths = 100 servings, 15 special => 85 normal + 15 special = 100
    expect(calculateLunchDietBreakdown(lunchHeadcountForItem('food_booth', 2), { halal: 10, allergy: 5 })).toEqual({
      totalSpecial: 15,
      normalCount: 85,
      totalHeadcount: 100,
      exceeds: false,
    });

    // Exceeds case
    expect(calculateLunchDietBreakdown(50, { halal: 30, allergy: 25 })).toEqual({
      totalSpecial: 55,
      normalCount: 0,
      totalHeadcount: 50,
      exceeds: true,
    });
  });

  it('26.2 formatDietSummary, getDietTotal and formatLunchDietBreakdown include allergy count', () => {
    const extraJson = JSON.stringify({
      diet: { halal: 3, vegetarian: 2, jay: 1, allergy: 4, allergy_note: 'แพ้กุ้ง 4 คน' },
    });
    expect(getDietTotal({ extra_details: extraJson })).toBe(10);
    expect(formatDietSummary({ extra_details: extraJson })).toBe(
      'ฮาลาล 3, มังสวิรัติ 2, เจ 1, แพ้อาหาร 4 • แพ้กุ้ง 4 คน'
    );
    expect(formatLunchDietBreakdown(100, { halal: 3, vegetarian: 2, jay: 1, allergy: 4 })).toBe(
      'อาหารปกติ 90 + อาหารพิเศษ/แพ้อาหาร 10 = รวม 100 คน'
    );
  });

  it('26.3 rejects more than 1 lunch type in a single day', () => {
    expect(() =>
      validateBookingPayload(
        payload({
          items: [
            { item_code: 'chinese_table', quantity: 5 },
            { item_code: 'food_booth', quantity: 1 },
          ],
        }),
        250
      )
    ).toThrow(ValidationError);

    expect(() =>
      validateBookingPayload(
        payload({
          days: 2,
          items_by_day: [
            [{ item_code: 'lunch_set', quantity: 50 }],
            [
              { item_code: 'buffet150', quantity: 50 },
              { item_code: 'boxed', quantity: 10 },
            ],
          ],
        }),
        250
      )
    ).toThrow(ValidationError);
  });

  it('26.4 rejects more than 1 snack set per day while allowing add-on drinks with a snack set', () => {
    expect(() =>
      validateBookingPayload(
        payload({
          items: [
            { item_code: 'tea1', quantity: 50 },
            { item_code: 'tea2', quantity: 50 },
          ],
        }),
        250
      )
    ).toThrow(ValidationError);

    expect(() =>
      validateBookingPayload(
        payload({
          items: [
            { item_code: 'lunch_set', quantity: 100 },
            { item_code: 'tea1', quantity: 100 },
            { item_code: 'water350', quantity: 100 },
            { item_code: 'juice', quantity: 50 },
          ],
        }),
        250
      )
    ).not.toThrow();
  });

  it('26.5 rejects diet total exceeding ordered lunch headcount and stores allergy count when valid', async () => {
    await expect(
      createBookingAtomic(
        db,
        payload({
          items: [{ item_code: 'lunch_set', quantity: 100 }],
          extra_details: { diet: { halal: 60, allergy: 50 } },
        })
      )
    ).rejects.toThrow(ValidationError);

    const { booking } = await createBookingAtomic(
      db,
      payload({
        items: [{ item_code: 'lunch_set', quantity: 100 }],
        extra_details: { diet: { halal: 4, vegetarian: 1, jay: 0, allergy: 5, allergy_note: 'แพ้ถั่ว 5 คน' } },
      })
    );

    expect(JSON.parse(booking.extra_details!)).toEqual({
      diet: { halal: 4, vegetarian: 1, jay: 0, allergy: 5, allergy_note: 'แพ้ถั่ว 5 คน' },
    });
    expect(booking.total_price_thb).toBe(100 * 150);
  });
});
