import type { BookingWithDetails } from "./line-service";
import { getEffectiveRoomFeeCatalog } from "./room-fees";
import { resolveRoomRateTier } from "./types";

/** Made-up booking behind every admin "send sample" button. Fees come from the current price table. Never written to the database. */
export async function buildSampleBooking(
  db: D1Database,
  over: Record<string, unknown> = {}
): Promise<BookingWithDetails> {
  const starts = Math.floor(Date.now() / 86400_000 + 14) * 86400 + 2 * 3600; // 09:00 Bangkok, two weeks out
  const ends = starts + 3 * 3600;
  const rate = (await getEffectiveRoomFeeCatalog(db)).aviation4.seminar;
  return {
    id: "sample",
    booking_code: "BK-SAMPLE-01",
    room_id: "aviation4",
    activity_name: "ตัวอย่าง: ยืนยันการจอง",
    meeting_type: "seminar",
    table_layout: "boardroom",
    starts_at: starts,
    ends_at: ends,
    days_total: 1,
    attendees_count: 50,
    staff_count: 5,
    vvip_seats: 0,
    vip_seats: 0,
    room_fee_thb: resolveRoomRateTier(ends - starts) === "half_day" ? rate.halfDayRate : rate.dailyRate,
    deposit_thb: rate.deposit,
    total_price_thb: 0,
    organization_name: "หน่วยงานตัวอย่าง",
    coordinator_name: "ผู้ทดสอบ ระบบ",
    coordinator_phone: "0800000000",
    coordinator_email: "sample@example.com",
    status: "approved",
    items: [],
    ...over,
  } as BookingWithDetails;
}
