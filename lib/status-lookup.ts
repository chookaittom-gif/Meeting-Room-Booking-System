import type { BookingRecord } from './types';
import { baseBookingCode } from './types';
import { attachGroupMenus } from './line-service';
import { formatSnackTimes } from './booking-extras';

export const LOOKUP_WINDOW_SEC = 15 * 60;
export const LOOKUP_MAX_FAILS_PER_IP = 10;
export const LOOKUP_MAX_FAILS_PER_CODE = 30; // 4 digits = 10,000 guesses: also cap across all IPs

export const LOOKUP_NOT_FOUND_MESSAGE = 'ไม่พบรายการจอง หรือรหัสอ้างอิงไม่ตรงกับเลข 4 ตัวท้ายของเบอร์โทรที่ให้ไว้';

const CODE_RE = /^BK-\d{6}-[A-Z0-9]{4}(-D\d+)?$/;

/** Public view of a booking: no coordinator name/phone/email/LINE, no invoice data. */
export interface PublicBookingStatus {
  booking_code: string;
  status: string;
  activity_name: string;
  room_id: string;
  starts_at: number;
  ends_at: number;
  setup_starts_at: number | null;
  snack_times: string | null; // pre-formatted; extra_details (diet/allergy) is never exposed here
  days_total: number;
  room_fee_total_thb: number;
  food_total_thb: number;
  deposit_thb: number;
  grand_total_thb: number;
  reject_reason: string | null;
}

export type LookupResult =
  | { kind: 'ok'; booking: PublicBookingStatus }
  | { kind: 'invalid' }
  | { kind: 'not_found' }
  | { kind: 'rate_limited'; retryAfterSec: number };

export function normalizeBookingCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = baseBookingCode(input.trim().toUpperCase());
  return CODE_RE.test(code) ? code : null;
}

export async function hashClientKey(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function failCount(db: D1Database, key: string, windowStart: number): Promise<number> {
  const row = await db
    .prepare('SELECT count FROM status_lookup_attempts WHERE key = ? AND window_start = ?')
    .bind(key, windowStart)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

async function recordFailure(db: D1Database, keys: string[], windowStart: number): Promise<void> {
  const stmts = keys.map((k) =>
    db
      .prepare(
        `INSERT INTO status_lookup_attempts (key, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(key, window_start) DO UPDATE SET count = count + 1`
      )
      .bind(k, windowStart)
  );
  // Housekeeping: drop windows older than a day
  stmts.push(db.prepare('DELETE FROM status_lookup_attempts WHERE window_start < ?').bind(windowStart - 86400));
  await db.batch(stmts);
}

/**
 * Look up a booking by reference code + last 4 digits of the coordinator's phone.
 * Only FAILED attempts are counted. Wrong code and wrong digits return the same `not_found`.
 */
export async function lookupBookingStatus(
  db: D1Database,
  input: { code?: unknown; phone_last4?: unknown },
  clientId: string
): Promise<LookupResult> {
  const code = normalizeBookingCode(input.code);
  const last4 = typeof input.phone_last4 === 'string' ? input.phone_last4.trim() : '';
  if (!code || !/^\d{4}$/.test(last4)) return { kind: 'invalid' };

  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / LOOKUP_WINDOW_SEC) * LOOKUP_WINDOW_SEC;
  const ipKey = `ip:${await hashClientKey(clientId)}`;
  const codeKey = `code:${code}`;

  const [ipFails, codeFails] = await Promise.all([failCount(db, ipKey, windowStart), failCount(db, codeKey, windowStart)]);
  if (ipFails >= LOOKUP_MAX_FAILS_PER_IP || codeFails >= LOOKUP_MAX_FAILS_PER_CODE) {
    return { kind: 'rate_limited', retryAfterSec: windowStart + LOOKUP_WINDOW_SEC - now };
  }

  const row = await db
    .prepare('SELECT * FROM bookings WHERE booking_code = ? AND day_index = 1')
    .bind(code)
    .first<BookingRecord>();

  if (!row || !row.coordinator_phone || row.coordinator_phone.slice(-4) !== last4) {
    await recordFailure(db, [ipKey, codeKey], windowStart);
    return { kind: 'not_found' };
  }

  const days = row.days_total && row.days_total > 1 ? row.days_total : 1;
  const grouped: { id: string; days_total?: number; booking_group_id?: string | null; group_food_total_thb?: number } = { ...row };
  try {
    await attachGroupMenus(db, grouped);
  } catch {
    // fall back to day-1 x days
  }
  const foodTotal = grouped.group_food_total_thb ?? row.total_price_thb * days;
  const roomFeeTotal = (row.room_fee_thb ?? 0) * days;

  let rejectReason: string | null = null;
  if (row.status === 'rejected') {
    const h = await db
      .prepare(`SELECT reason FROM booking_status_history WHERE booking_id = ? AND to_status = 'rejected' ORDER BY changed_at DESC, rowid DESC LIMIT 1`)
      .bind(row.id)
      .first<{ reason: string | null }>();
    rejectReason = h?.reason ?? null;
  }

  return {
    kind: 'ok',
    booking: {
      booking_code: row.booking_code,
      status: row.status,
      activity_name: row.activity_name,
      room_id: row.room_id,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      setup_starts_at: row.setup_starts_at ?? null,
      snack_times: formatSnackTimes(row),
      days_total: days,
      room_fee_total_thb: roomFeeTotal,
      food_total_thb: foodTotal,
      deposit_thb: row.deposit_thb ?? 0,
      grand_total_thb: roomFeeTotal + foodTotal,
      reject_reason: rejectReason,
    },
  };
}
