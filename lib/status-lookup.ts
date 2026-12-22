import type { BookingRecord, PaymentStatus } from './types';
import { baseBookingCode } from './types';
import { attachGroupMenus, formatCateringText, type DayMenu } from './line-service';
import { formatSnackTimes } from './booking-extras';
import { hashClientKey, releaseAttempt, takeAttempt } from './rate-limit';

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
  catering_items: string | null; // pre-formatted item list; null when the booking has no food order
  days_total: number;
  room_fee_total_thb: number;
  food_total_thb: number;
  deposit_thb: number;
  grand_total_thb: number;
  reject_reason: string | null;
  payment_status: PaymentStatus;
  payment_note: string | null;
  payment_verified_at: number | null;
  can_cancel: boolean;
  payment_method: 'transfer' | 'cash';
}

/** Booker may cancel until the day before (Bangkok date), while no slip was sent and nothing is paid. */
export function canSelfCancel(
  b: { status: string; starts_at: number; payment_status?: string | null; payment_slip_uploaded_at?: number | null },
  nowSec = Math.floor(Date.now() / 1000)
): boolean {
  const bkkDay = (sec: number) => Math.floor((sec + 7 * 3600) / 86400);
  return (
    (b.status === 'pending' || b.status === 'approved') &&
    !b.payment_slip_uploaded_at &&
    b.payment_status !== 'verified' &&
    bkkDay(nowSec) < bkkDay(b.starts_at)
  );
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

/**
 * Look up a booking by reference code + last 4 digits of the coordinator's phone.
 * Only FAILED attempts stay counted. Wrong code and wrong digits return the same `not_found`.
 */
export async function lookupBookingStatus(
  db: D1Database,
  input: { code?: unknown; phone_last4?: unknown },
  clientId: string
): Promise<LookupResult> {
  const code = normalizeBookingCode(input.code);
  const last4 = typeof input.phone_last4 === 'string' ? input.phone_last4.trim() : '';
  if (!code || !/^\d{4}$/.test(last4)) return { kind: 'invalid' };

  // Both attempts are counted before the digits are checked. The address goes first, so a blocked
  // address cannot use up the code's allowance.
  const ip = await takeAttempt(db, `ip:${await hashClientKey(clientId)}`, LOOKUP_WINDOW_SEC);
  if (ip.count > LOOKUP_MAX_FAILS_PER_IP) return { kind: 'rate_limited', retryAfterSec: ip.retryAfterSec };
  const perCode = await takeAttempt(db, `code:${code}`, LOOKUP_WINDOW_SEC);
  if (perCode.count > LOOKUP_MAX_FAILS_PER_CODE) {
    await releaseAttempt(db, ip);
    return { kind: 'rate_limited', retryAfterSec: perCode.retryAfterSec };
  }

  const row = await db
    .prepare('SELECT * FROM bookings WHERE booking_code = ? AND day_index = 1')
    .bind(code)
    .first<BookingRecord>();

  if (!row || !row.coordinator_phone || row.coordinator_phone.slice(-4) !== last4) {
    return { kind: 'not_found' }; // both attempts stay counted
  }
  await releaseAttempt(db, ip);
  await releaseAttempt(db, perCode);

  const days = row.days_total && row.days_total > 1 ? row.days_total : 1;
  const grouped: { id: string; days_total?: number; booking_group_id?: string | null; group_food_total_thb?: number; day_menus?: DayMenu[] } = { ...row };
  try {
    await attachGroupMenus(db, grouped);
  } catch {
    // fall back to day-1 x days
  }
  const foodTotal = grouped.group_food_total_thb ?? row.total_price_thb * days;
  const roomFeeTotal = (row.room_fee_thb ?? 0) * days;

  // Day-1 items always fetched: multi-day with identical menus falls back to the items path in formatCateringText
  const day1Items = (
    await db
      .prepare('SELECT item_name, quantity FROM booking_items WHERE booking_id = ?')
      .bind(row.id)
      .all<{ item_name: string; quantity: number }>()
  ).results ?? [];
  const cateringItems =
    foodTotal > 0
      ? formatCateringText({ items: day1Items, day_menus: grouped.day_menus, days_total: days })
      : null;

  let rejectReason: string | null = null;
  if (row.status === 'rejected') {
    const h = await db
      .prepare(`SELECT reason FROM booking_status_history WHERE booking_id = ? AND to_status = 'rejected' ORDER BY changed_at DESC, rowid DESC LIMIT 1`)
      .bind(row.id)
      .first<{ reason: string | null }>();
    rejectReason = h?.reason ?? null;
  }

  const paymentStatus: PaymentStatus = (row.payment_status as PaymentStatus) || 'unpaid';
  const showPaymentNote = paymentStatus === 'rejected' || paymentStatus === 'verified';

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
      catering_items: cateringItems,
      days_total: days,
      room_fee_total_thb: roomFeeTotal,
      food_total_thb: foodTotal,
      deposit_thb: row.deposit_thb ?? 0,
      grand_total_thb: roomFeeTotal + foodTotal,
      reject_reason: rejectReason,
      payment_status: paymentStatus,
      payment_note: showPaymentNote ? (row.payment_note ?? null) : null,
      payment_verified_at: paymentStatus === 'verified' ? (row.payment_verified_at ?? null) : null,
      can_cancel: canSelfCancel(row),
      payment_method: row.payment_method === 'cash' ? 'cash' : 'transfer',
    },
  };
}
