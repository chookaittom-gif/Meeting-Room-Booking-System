import { describe, it, expect, beforeEach } from 'vitest';
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from './sqlite-d1-adapter';
import { getMonthlyReport, reportMonthOptions } from '../lib/monthly-report';
import { getBookingStats } from '../lib/stats';

const H = 3600;
const DAY = 86400;
// 2030-03-04 09:00 Bangkok
const day1 = Math.floor(Date.UTC(2030, 2, 4, 2, 0, 0) / 1000);

describe('Phase 12: stats and monthly report count a multi-day group once', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
  });

  // Inserts `days` rows (3h each) linked as one group; group id = first row id
  const seedGroup = async (code: string, days: number, status: string, firstStart = day1) => {
    for (let i = 0; i < days; i++) {
      await db.prepare(`
        INSERT INTO bookings (
          id, request_key, booking_code, room_id, activity_name, coordinator_name, coordinator_phone,
          meeting_type, attendees_count, staff_count, table_layout, starts_at, ends_at, status,
          total_price_thb, room_fee_thb, deposit_thb, created_at, updated_at,
          booking_group_id, day_index, days_total
        ) VALUES (?, ?, ?, 'floor7', 'อบรม', 'สุดา', '0891234567',
          'seminar', 50, 2, 'classroom', ?, ?, ?, 0, 30000, ?, 1, 1, ?, ?, ?)
      `).bind(
        `${code}-${i}`, `${code}-rk-${i}`, i === 0 ? code : `${code}-D${i + 1}`,
        firstStart + i * DAY, firstStart + i * DAY + 3 * H, status, i === 0 ? 15000 : 0,
        days > 1 ? `${code}-0` : null, i + 1, days
      ).run();
    }
  };

  it('12.30 monthly report: count 1 per group, hours and fees sum per day', async () => {
    await seedGroup('G1', 3, 'approved');
    await seedGroup('S1', 1, 'approved', day1 + 10 * DAY);
    const r = await getMonthlyReport(db, '2030-03');
    const row = r.rooms.find((x) => x.room_id === 'floor7')!;
    expect(row.count).toBe(2); // 1 group + 1 single
    expect(row.hours).toBe(12); // 4 days x 3h
    expect(r.total_bookings).toBe(2);
    expect(r.purposes.find((p) => p.meeting_type === 'seminar')!.count).toBe(2);
    expect(r.financial.room_fee_thb).toBe(4 * 30000);
    expect(r.financial.deposit_thb).toBe(2 * 15000); // deposit once per booking (group + single)
  });

  it('12.31 monthly report: non-approved groups count once per status', async () => {
    await seedGroup('G2', 3, 'cancelled');
    await seedGroup('G3', 2, 'pending', day1 + 5 * DAY);
    await seedGroup('G4', 2, 'rejected', day1 + 10 * DAY);
    const r = await getMonthlyReport(db, '2030-03');
    expect(r.pending_count).toBe(1);
    expect(r.rejected_count).toBe(1);
    expect(r.cancelled_count).toBe(2); // old rejected rows count as cancelled
    expect(r.total_bookings).toBe(0);
  });

  it('12.33 utilization is capped at 100% while hours stay real', async () => {
    // one 200h approved booking in a month with 168h capacity (21 weekdays x 8h)
    await db.prepare(`
      INSERT INTO bookings (
        id, request_key, booking_code, room_id, activity_name, coordinator_name, coordinator_phone,
        meeting_type, attendees_count, staff_count, table_layout, starts_at, ends_at, status,
        total_price_thb, room_fee_thb, deposit_thb, created_at, updated_at
      ) VALUES ('big', 'rk-big', 'BIG', 'floor7', 'งานยาว', 'สุดา', '0891234567',
        'seminar', 50, 2, 'classroom', ?, ?, 'approved', 0, 0, 0, 1, 1)
    `).bind(day1, day1 + 200 * H).run();
    const r = await getMonthlyReport(db, '2030-03');
    expect(r.total_hours).toBe(200);
    expect(r.rooms.find((x) => x.room_id === 'floor7')!.utilization_pct).toBe(100);
    expect(r.overall_utilization_pct).toBeLessThanOrEqual(100);
  });

  it('12.34 report annex rows carry day_index and days_total', async () => {
    await seedGroup('G4', 3, 'approved');
    const r = await getMonthlyReport(db, '2030-03');
    expect(r.approved_bookings.map((b) => [b.day_index, b.days_total])).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it('12.32 stats: monthly + room counts once per group, approved hours per day', async () => {
    await seedGroup('G3', 3, 'approved');
    const s = await getBookingStats(db, 12, new Date(Date.UTC(2030, 2, 15)));
    const march = s.monthly.find((m) => m.month === '2030-03')!;
    expect(march.counts.approved).toBe(1);
    expect(march.hours_approved).toBe(9);
    const room = s.rooms.find((x) => x.room_id === 'floor7')!;
    expect(room.count).toBe(1);
    expect(room.hours_approved).toBe(9);
  });

  it('12.35 stats: a group crossing a month boundary is one booking in the status summary', async () => {
    // 2030-02-27 .. 2030-03-01 (Bangkok), 3 days
    await seedGroup('GX', 3, 'approved', day1 - 5 * DAY);
    const s = await getBookingStats(db, 12, new Date(Date.UTC(2030, 2, 15)));
    expect(s.monthly.find((m) => m.month === '2030-02')!.counts.approved).toBe(1);
    expect(s.monthly.find((m) => m.month === '2030-03')!.counts.approved).toBe(1);
    expect(s.status_summary.approved).toBe(1);
  });
});

describe('report month dropdown', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
  });

  it('keeps 12 months when nothing is booked ahead', async () => {
    const opts = await reportMonthOptions(db, '2026-12');
    expect(opts).toHaveLength(12);
    expect(opts[11]).toEqual({ key: '2026-12', label: 'ธันวาคม 2569' });
  });

  it('extends to the latest approved booking month and marks future months', async () => {
    // 2027-01-31 23:00 UTC is already February in Bangkok
    const ts = Math.floor(Date.UTC(2027, 0, 31, 23) / 1000);
    await db.prepare(`
      INSERT INTO bookings (
        id, request_key, booking_code, room_id, activity_name, coordinator_name, coordinator_phone,
        meeting_type, attendees_count, staff_count, table_layout, starts_at, ends_at, status,
        total_price_thb, room_fee_thb, deposit_thb, created_at, updated_at
      ) VALUES ('f', 'f-rk', 'F1', 'floor7', 'อบรม', 'สุดา', '0891234567',
        'seminar', 50, 2, 'classroom', ?, ?, 'approved', 0, 0, 0, 1, 1)
    `).bind(ts, ts + 3600).run();
    const opts = await reportMonthOptions(db, '2026-12');
    expect(opts).toHaveLength(14);
    expect(opts[0].key).toBe('2026-01');
    expect(opts.slice(-2)).toEqual([
      { key: '2027-01', label: 'มกราคม 2570 (ล่วงหน้า)' },
      { key: '2027-02', label: 'กุมภาพันธ์ 2570 (ล่วงหน้า)' },
    ]);
    // Two years later that booking is the first one: still selectable
    const later = await reportMonthOptions(db, '2029-02');
    expect(later).toHaveLength(25);
    expect(later[0]).toEqual({ key: '2027-02', label: 'กุมภาพันธ์ 2570' });
  });
});
