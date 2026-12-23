import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { updateBookingStatus, StatusTransitionError, ValidationError } from "@/lib/booking-service";
import { sendLineApprovedNotification } from "@/lib/line-service";
import type { BookingStatus } from "@/lib/types";
import { sendTelegramApprovedNotification, sendTelegramClosedNotification } from "@/lib/telegram-service";
import { sendBookingReceivedEmail } from "@/lib/email-service";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง กรุณาเข้าสู่ระบบในฐานะผู้ดูแล" }, { status: 401 });
    }

    const session = await getAdminSession(token);
    if (!session) {
      return NextResponse.json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
    }

    if (session.role === "staff") {
      return NextResponse.json(
        { error: "บัญชีระดับเจ้าหน้าที่ (Staff) ไม่มีสิทธิ์เปลี่ยนสถานะหรืออนุมัติการจอง" },
        { status: 403 }
      );
    }

    const { id: bookingId } = await params;
    const body = (await req.json().catch(() => ({}))) as any; // bad JSON -> the 400 checks below
    const { from_status, to_status, reason } = body ?? {};

    if (typeof from_status !== "string" || typeof to_status !== "string" || !from_status || !to_status) {
      return NextResponse.json({ error: "จำเป็นต้องระบุ from_status และ to_status" }, { status: 400 });
    }
    if (reason !== undefined && reason !== null && typeof reason !== "string") {
      return NextResponse.json({ error: "รูปแบบเหตุผลไม่ถูกต้อง", code: "VALIDATION_ERROR" }, { status: 400 });
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    if (to_status === "rejected") {
      return NextResponse.json({ error: "ระบบไม่มีสถานะไม่อนุมัติแล้ว กรุณาใช้การยกเลิกการจอง", code: "VALIDATION_ERROR" }, { status: 400 });
    }

    await updateBookingStatus(
      db,
      bookingId,
      from_status as BookingStatus,
      to_status as BookingStatus,
      session.adminId,
      reason
    );

    let lineNotification = null;
    // Multi-day: notifications and the LINE queue belong to the day-1 (lead) row
    const row = await db.prepare("SELECT booking_group_id FROM bookings WHERE id = ?").bind(bookingId).first<{ booking_group_id: string | null }>();
    const leadId = row?.booking_group_id ?? bookingId;
    if (to_status === "approved") {
      // Only rows left pending from the old approval flow reach this
      try {
        lineNotification = await sendLineApprovedNotification(db, leadId);
      } catch (lineErr) {
        console.error("Non-blocking LINE notification failed:", lineErr);
      }
      await sendTelegramApprovedNotification(db, leadId); // never throws
      await sendBookingReceivedEmail(db, leadId, req.nextUrl?.origin); // never throws
    } else if (to_status === "cancelled") {
      // Telegram only: LINE deliberately stays silent here. Never throws.
      await sendTelegramClosedNotification(db, leadId, {
        status: to_status,
        wasApproved: from_status === "approved",
        byAdmin: session.displayName || session.username,
        reason,
      });
    }

    return NextResponse.json({
      success: true,
      message: `เปลี่ยนสถานะเป็น ${to_status} สำเร็จแล้ว`,
      status: to_status,
      line_notification: lineNotification,
    });
  } catch (err: any) {
    if (err instanceof StatusTransitionError) {
      return NextResponse.json({ error: err.message, code: "TRANSITION_ERROR" }, { status: 409 });
    }
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message, code: "VALIDATION_ERROR" }, { status: 400 });
    }
    console.error("Booking status update error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการปรับปรุงสถานะ" }, { status: 500 });
  }
}
