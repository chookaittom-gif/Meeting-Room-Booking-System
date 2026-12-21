import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { PublicCalendarEvent } from "@/lib/types";
import { addDaysToDateStr, countBookingDays } from "@/lib/date-utils";
import {
  bangkokDateToStartEpoch,
  isValidDateStr,
  MAX_CALENDAR_RANGE_DAYS,
} from "@/lib/calendar-rooms";

export async function GET(req: NextRequest) {
  try {
    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const { searchParams } = new URL(req.url);
    const roomId = searchParams.get("room_id");
    const status = searchParams.get("status");

    // Public calendar query: Strictly omit coordinator PII!
    let sql = `
      SELECT 
        b.id,
        b.booking_code,
        b.room_id,
        r.name as room_name,
        b.activity_name,
        b.meeting_type,
        b.starts_at,
        b.ends_at,
        b.status,
        b.day_index,
        b.days_total
      FROM bookings b
      JOIN rooms r ON b.room_id = r.id
      WHERE 1=1
    `;
    const bindings: any[] = [];

    if (roomId && roomId !== "all") {
      sql += " AND b.room_id = ?";
      bindings.push(roomId);
    }

    if (status && status !== "all") {
      sql += " AND b.status = ?";
      bindings.push(status);
    }

    // Always bounded by date, so history never crowds new bookings out of the result.
    // ?from=YYYY-MM-DD&to=YYYY-MM-DD takes precedence (max 93 days inclusive, Bangkok overlap);
    // ?month=YYYY-MM = that Bangkok month; without either, today onwards.
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    if (fromParam !== null || toParam !== null) {
      if (!isValidDateStr(fromParam) || !isValidDateStr(toParam)) {
        return NextResponse.json(
          { error: "รูปแบบวันที่ from/to ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)" },
          { status: 400 }
        );
      }
      const spanDays = countBookingDays(fromParam, toParam);
      if (spanDays === 0) {
        return NextResponse.json(
          { error: "วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด" },
          { status: 400 }
        );
      }
      if (spanDays > MAX_CALENDAR_RANGE_DAYS) {
        return NextResponse.json(
          { error: `ช่วงวันที่ต้องไม่เกิน ${MAX_CALENDAR_RANGE_DAYS} วัน` },
          { status: 400 }
        );
      }
      const fromEpoch = bangkokDateToStartEpoch(fromParam);
      const toExclusiveEpoch = bangkokDateToStartEpoch(addDaysToDateStr(toParam, 1));
      sql += " AND b.starts_at < ? AND b.ends_at > ?";
      bindings.push(toExclusiveEpoch, fromEpoch);
    } else {
      const month = searchParams.get("month");
      const match = month?.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
      if (match) {
        const [year, mon] = [Number(match[1]), Number(match[2])];
        sql += " AND b.starts_at >= ? AND b.starts_at < ?";
        bindings.push(Date.UTC(year, mon - 1, 1) / 1000 - 7 * 3600, Date.UTC(year, mon, 1) / 1000 - 7 * 3600);
      } else {
        const bangkokNow = Math.floor(Date.now() / 1000) + 7 * 3600;
        sql += " AND b.starts_at >= ?";
        bindings.push(bangkokNow - (bangkokNow % 86400) - 7 * 3600);
      }
    }

    sql += " ORDER BY b.starts_at ASC LIMIT 1000"; // two rooms cannot fill this in one month

    const stmt = db.prepare(sql);
    const res = await (bindings.length > 0 ? stmt.bind(...bindings).all() : stmt.all());

    // Format events with Bangkok date/time strings for easy frontend consumption
    const events: PublicCalendarEvent[] = (res.results as any[]).map((row) => ({
      id: row.id,
      booking_code: row.booking_code,
      room_id: row.room_id,
      room_name: row.room_name,
      activity_name: row.activity_name,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      status: row.status,
      day_index: row.day_index,
      days_total: row.days_total,
    }));

    return NextResponse.json({ success: true, events });
  } catch (err: any) {
    console.error("Public calendar fetch error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการดึงข้อมูลปฏิทิน" }, { status: 500 });
  }
}
