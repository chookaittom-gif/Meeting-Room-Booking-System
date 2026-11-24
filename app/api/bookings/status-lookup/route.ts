import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { lookupBookingStatus, LOOKUP_NOT_FOUND_MESSAGE } from "@/lib/status-lookup";

// Public: booker checks a request with reference code + last 4 digits of the coordinator's phone.
// Returns status/time/amounts only (no names, phone, email or invoice data).
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { code?: unknown; phone_last4?: unknown };

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const clientId =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";

    const result = await lookupBookingStatus(db, body, clientId);

    if (result.kind === "invalid") {
      return NextResponse.json(
        { error: "กรุณากรอกรหัสอ้างอิง (เช่น BK-202611-AB12) และเลข 4 ตัวท้ายของเบอร์โทรให้ถูกต้อง", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }
    if (result.kind === "rate_limited") {
      return NextResponse.json(
        { error: "ค้นหาผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง", code: "RATE_LIMITED" },
        { status: 429, headers: { "Retry-After": String(result.retryAfterSec) } }
      );
    }
    if (result.kind === "not_found") {
      return NextResponse.json({ error: LOOKUP_NOT_FOUND_MESSAGE, code: "NOT_FOUND" }, { status: 404 });
    }

    return NextResponse.json({ success: true, booking: result.booking });
  } catch (err) {
    console.error("Status lookup error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการค้นหา กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
