import { describe, it, expect, beforeEach } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic, ValidationError } from '../lib/booking-service';
import { CreateBookingPayload, ROOM_LIST, ROOM_FEE_CATALOG, getLayoutCapacity } from '../lib/types';

const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

describe('Phase 30: Boardroom-only rooms', () => {
  let db: D1Database;
  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'teak',
    activity_name: 'ประชุมคณะ',
    coordinator_name: 'ผู้ประสานงาน',
    coordinator_phone: '0891234567',
    coordinator_email: 'coord@example.com',
    organization_name: 'หน่วยงาน', accept_terms: true,
    meeting_type: 'seminar',
    attendees_count: 18,
    staff_count: 2,
    table_layout: 'boardroom',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [],
    ...o,
  });

  it('lists 6 rooms and new rooms use the Hybrid Learning Room rate', () => {
    expect(ROOM_LIST.map((r) => r.id)).toEqual(['floor7', 'floor2', 'owlActivity', 'hybridLearning', 'aviation4', 'teak']);
    expect(ROOM_FEE_CATALOG.owlActivity).toEqual(ROOM_FEE_CATALOG.hybridLearning);
    expect(ROOM_FEE_CATALOG.teak.seminar.dailyRate).toBe(ROOM_FEE_CATALOG.hybridLearning.seminar.dailyRate);
    expect(ROOM_FEE_CATALOG.aviation4.seminar.dailyRate).toBe(ROOM_FEE_CATALOG.hybridLearning.seminar.dailyRate);
  });

  it('accepts boardroom and rejects other layouts for fixed-layout rooms', async () => {
    expect(getLayoutCapacity('hybridLearning', 'boardroom')).toBe(40);
    for (const room_id of ['hybridLearning', 'teak', 'aviation4']) {
      const { booking } = await createBookingAtomic(db, payload({ room_id, starts_at: nine, ends_at: nine + 3 * H }));
      expect(booking.room_id).toBe(room_id);
      await expect(createBookingAtomic(db, payload({ room_id, table_layout: 'theater' }))).rejects.toThrow(ValidationError);
    }
  });
});
