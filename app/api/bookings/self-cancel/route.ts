import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { lookupBookingStatus, normalizeBookingCode, LOOKUP_NOT_FOUND_MESSAGE } from "@/lib/status-lookup";
import { clientIdOf } from "@/lib/rate-limit";
import { updateBookingStatus, StatusTransitionError } from "@/lib/booking-service";
import { sendTelegramClosedNotification } from "@/lib/telegram-service";
import type { BookingStatus } from "@/lib/types";

// Public: the booker cancels their own request. Identity is re-checked here (code + last 4 digits,
// same rate limit and generic error as the lookup); a booking id from the client is never accepted.
export async function POST(req: NextRequest) {
  try {
    const body = ((await req.json().catch(() => null)) ?? {}) as { code?: unknown; phone_last4?: unknown; reason?: unknown };
    const note = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
    if (!note) return NextResponse.json({ error: "กรุณาระบุเหตุผลการยกเลิก" }, { status: 400 });

    const db = await getD1Database();
    if (!db) return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });

    const found = await lookupBookingStatus(db, body, clientIdOf(req.headers));
    if (found.kind === "invalid") return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
    if (found.kind === "rate_limited") {
      return NextResponse.json({ error: "ทำรายการผิดหลายครั้งเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429, headers: { "Retry-After": String(found.retryAfterSec) } });
    }
    if (found.kind === "not_found") return NextResponse.json({ error: LOOKUP_NOT_FOUND_MESSAGE }, { status: 404 });

    const blocked = "ยกเลิกเองไม่ได้ (ยกเลิกได้ก่อนวันใช้ห้องอย่างน้อย 1 วัน) กรุณาติดต่อเจ้าหน้าที่";
    if (!found.booking.can_cancel) return NextResponse.json({ error: blocked }, { status: 409 });

    const row = await db
      .prepare("SELECT id, status FROM bookings WHERE booking_code = ? AND day_index = 1")
      .bind(normalizeBookingCode(body.code))
      .first<{ id: string; status: BookingStatus }>();
    if (!row) return NextResponse.json({ error: LOOKUP_NOT_FOUND_MESSAGE }, { status: 404 });

    const reason = `ผู้จองยกเลิกเอง: ${note}`;
    await updateBookingStatus(db, row.id, row.status, "cancelled", "booker", reason, { requireUnpaid: true });

    await sendTelegramClosedNotification(db, row.id, {
      status: "cancelled",
      wasApproved: row.status === "approved",
      byAdmin: "ผู้จอง (ยกเลิกเอง)",
      reason,
    }).catch((e) => console.error("Telegram self-cancel notification error:", e));

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof StatusTransitionError) return NextResponse.json({ error: err.message }, { status: 409 });
    console.error("POST /api/bookings/self-cancel error:", err);
    return NextResponse.json({ error: "ยกเลิกไม่สำเร็จ กรุณาตรวจสอบสถานะก่อนลองใหม่" }, { status: 500 });
  }
}
