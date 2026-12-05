import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { dayBounds, BusyRange } from "@/lib/availability";
import { OCCUPIED_FROM_SQL } from "@/lib/booking-service";

// Read-only: busy time ranges (incl. setup time) of one room on one day. No personal data.
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const room = searchParams.get("room") ?? "";
    const date = searchParams.get("date") ?? "";

    if (!/^[a-z0-9_-]{1,32}$/.test(room) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) {
      return NextResponse.json({ error: "พารามิเตอร์ไม่ถูกต้อง", code: "VALIDATION_ERROR" }, { status: 400 });
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    // Whole bookable day (06:00–19:00), not just service hours: early/evening bookings clash too.
    const midnight = dayBounds(date).open - (8 * 60 + 30) * 60;
    const [open, close] = [midnight + 6 * 3600, midnight + 19 * 3600];
    const { results } = await db
      .prepare(
        `SELECT ${OCCUPIED_FROM_SQL} AS starts_at, ends_at, status FROM bookings
         WHERE room_id = ? AND status IN ('pending', 'approved') AND ${OCCUPIED_FROM_SQL} < ? AND ends_at > ?
         ORDER BY 1`
      )
      .bind(room, close, open)
      .all<BusyRange>();

    return NextResponse.json({ success: true, busy: results ?? [] });
  } catch (err) {
    console.error("Availability fetch error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการตรวจสอบช่วงเวลา" }, { status: 500 });
  }
}
