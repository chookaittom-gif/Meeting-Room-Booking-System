// Phase 21: fixes from the 2026-11-28 full-project review.
// 1) Booking codes must follow Bangkok (ICT) month, not the server's UTC month.
// 2) Stats must count one booking per group (multi-day = one booking), matching
//    the monthly/room queries which already use COALESCE(booking_group_id, id).
// 3) Shape checks: table_layout whitelist, rejection reason length cap.
// Pin TZ to UTC so the booking-code test reproduces the production Workers
// environment even on a +07:00 dev machine (this is exactly how the bug hid).
process.env.TZ = 'UTC';

import { describe, it, expect, beforeEach } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { generateBookingCode, validateBookingPayload, updateBookingStatus, ValidationError } from '../lib/booking-service';
import { getBookingStats, currentIctMonthKey } from '../lib/stats';
import { CreateBookingPayload, TableLayout } from '../lib/types';

// Epoch (seconds) for day N of an ICT month key at hourUtc, mirrors tests/phase8-stats.test.ts
const utc = (m: string, day: number, hourUtc = 2) => {
  const [y, mo] = m.split('-').map(Number);
  return Math.floor(Date.UTC(y, mo - 1, day, hourUtc, 0, 0) / 1000);
};

// 09:00 ICT on the Nth day from today, inside the 30-day advance window
// (day*86400 = UTC midnight of the matching UTC date; 09:00 ICT = 02:00 UTC)
const futureIctMorning = (offsetDays: number) => {
  const t = Date.now() + 7 * 3600 * 1000;
  const day = Math.floor(t / 86400000) + offsetDays;
  return day * 86400 + 2 * 3600;
};

interface SeedRow {
  id: string;
  groupId?: string | null;
  roomId: string;
  status: string;
  attendees: number;
  starts: number;
  hours: number;
}

const seedBooking = async (db: D1Database, row: SeedRow) => {
  await db
    .prepare(
      `INSERT INTO bookings (
         id, request_key, booking_code, room_id,
         activity_name, project_name, coordinator_name, coordinator_phone,
         meeting_type, attendees_count, staff_count, table_layout,
         vvip_seats, vip_seats, starts_at, ends_at, status, total_price_thb,
         created_at, updated_at, booking_group_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      row.id,
      `rk_${row.id}`,
      `BK-TEST-${row.id.toUpperCase()}`,
      row.roomId,
      'กิจกรรมทดสอบ',
      'โครงการทดสอบ',
      'ผู้ประสานงานทดสอบ',
      '0891234567',
      'seminar',
      row.attendees,
      2,
      'theater',
      0,
      0,
      row.starts,
      row.starts + row.hours * 3600,
      row.status,
      0,
      row.starts,
      row.starts,
      row.groupId ?? null
    )
    .run();
};

describe('Phase 21: review fixes', () => {
  describe('1) booking code month follows Bangkok (ICT, UTC+7)', () => {
    it('uses the ICT month at the month boundary, not the UTC month', () => {
      // 2026-12-01 00:30 ICT == 2026-11-30 17:30 UTC -> code must say 202612
      expect(generateBookingCode(new Date('2026-11-30T17:30:00Z'))).toMatch(/^BK-202612-[A-HJ-NP-Z2-9]{4}$/);
    });
    it('stays in the ICT month until midnight ICT', () => {
      // 2026-11-30 23:59 ICT == 2026-11-30 16:59 UTC -> still 202611
      expect(generateBookingCode(new Date('2026-11-30T16:59:00Z'))).toMatch(/^BK-202611-/);
    });
    it('matches the ICT month in the middle of a month regardless of server offset', () => {
      expect(generateBookingCode(new Date('2026-06-15T10:00:00Z'))).toMatch(/^BK-202606-/);
    });
  });

  describe('2) stats count one booking per group', () => {
    let db: D1Database;
    beforeEach(async () => {
      db = createMemoryD1Database();
      applyAllMigrations(db);
      setTestDatabase(db);
      const m = currentIctMonthKey();
      // One multi-day group: 3 daily rows (lead row carries booking_group_id = its own id)
      for (let d = 0; d < 3; d++) {
        await seedBooking(db, {
          id: d === 0 ? 'lead1' : `lead1-D${d + 1}`,
          groupId: 'lead1',
          roomId: 'floor2',
          status: 'approved',
          attendees: 30,
          starts: utc(m, 10 + d, 2), // 09:00 ICT each day
          hours: 2,
        });
      }
      // One single-day afternoon booking
      await seedBooking(db, {
        id: 'single1',
        roomId: 'floor7',
        status: 'approved',
        attendees: 50,
        starts: utc(m, 10, 6), // 13:00 ICT
        hours: 2,
      });
    });

    it('averages attendees once per booking group, not per day-row', async () => {
      const stats = await getBookingStats(db);
      // (30 + 50) / 2 = 40; per-row counting would give (30*3 + 50) / 4 = 35
      expect(stats.kpi.avg_attendees_this_month).toBe(40);
    });

    it('counts a multi-day group once in popular slots', async () => {
      const stats = await getBookingStats(db);
      expect(stats.popular_slots.morning).toBe(1); // group starts 09:00 ICT once
      expect(stats.popular_slots.afternoon).toBe(1);
    });
  });

  describe('3) table_layout whitelist', () => {
    const starts = futureIctMorning(3);
    const base: CreateBookingPayload = {
      request_key: 'rk_shape',
      room_id: 'floor2',
      activity_name: 'ทดสอบผังโต๊ะ',
      project_name: 'โครงการทดสอบ',
      coordinator_name: 'ผู้ประสานงาน',
      coordinator_phone: '0812345678',
      meeting_type: 'seminar',
      attendees_count: 10,
      staff_count: 0,
      table_layout: 'theater',
      vvip_seats: 0,
      vip_seats: 0,
      starts_at: starts,
      ends_at: starts + 3 * 3600,
      items: [],
    };

    it('rejects a table_layout outside the five supported layouts', () => {
      expect(() => validateBookingPayload({ ...base, table_layout: 'banquet' as TableLayout }, 100)).toThrow(ValidationError);
      expect(() => validateBookingPayload({ ...base, table_layout: '' as TableLayout }, 100)).toThrow(ValidationError);
    });

    it('accepts all five supported layouts', () => {
      for (const layout of ['theater', 'classroom', 'cluster', 'ushape', 'boardroom'] as TableLayout[]) {
        expect(() => validateBookingPayload({ ...base, table_layout: layout }, 100)).not.toThrow();
      }
    });
  });

  describe('4) rejection reason length cap (500 chars, matches the Telegram cut-off)', () => {
    let db: D1Database;
    beforeEach(async () => {
      db = createMemoryD1Database();
      applyAllMigrations(db);
      setTestDatabase(db);
      await seedBooking(db, {
        id: 'r1',
        roomId: 'floor2',
        status: 'pending',
        attendees: 10,
        starts: utc(currentIctMonthKey(), 15, 2),
        hours: 2,
      });
    });

    it('rejects a reason longer than 500 chars', async () => {
      await expect(updateBookingStatus(db, 'r1', 'pending', 'rejected', 'admin1', 'x'.repeat(501))).rejects.toThrow(ValidationError);
    });
    it('accepts a reason of exactly 500 chars', async () => {
      await expect(updateBookingStatus(db, 'r1', 'pending', 'rejected', 'admin1', 'x'.repeat(500))).resolves.toBeUndefined();
    });
  });
});
