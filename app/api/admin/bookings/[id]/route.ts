import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { getAdminBookingById } from "@/lib/admin-bookings";
import {
  deleteBooking,
  updatePendingBooking,
  BookingConflictError,
  BookingNotFoundError,
  StatusTransitionError,
  ValidationError,
  type UpdatePendingBookingPayload,
} from "@/lib/booking-service";
import { sendTelegramEditedNotification } from "@/lib/telegram-service";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
    }

    const session = await getAdminSession(token);
    if (!session) {
      return NextResponse.json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
    }

    if (session.role !== "admin" && session.role !== "superadmin") {
      return NextResponse.json(
        { error: "สิทธิ์การแก้ไขรายการจองจำกัดเฉพาะผู้ดูแลระบบ (Admin / Superadmin) เท่านั้น" },
        { status: 403 }
      );
    }

    const { id: bookingId } = await params;
    if (!bookingId || bookingId.length > 64) {
      return NextResponse.json({ error: "รหัสรายการจองไม่ถูกต้อง" }, { status: 400 });
    }

    const body = (await req.json().catch(() => null)) as UpdatePendingBookingPayload | null;
    if (!body) {
      return NextResponse.json({ error: "รูปแบบข้อมูลไม่ถูกต้อง" }, { status: 400 });
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const result = await updatePendingBooking(db, bookingId, body, session.adminId, {
      allowApproved: true,
    });
    const updatedBooking = await getAdminBookingById(db, result.leadId);
    // The group hears about a new room or date/time, and about other work details only for today.
    const detailChanges = result.todayAffected ? result.detailChanges : undefined;
    if (result.status === "approved" && (result.roomChange || result.timeChange || detailChanges)) {
      await sendTelegramEditedNotification(db, result.leadId, { byAdmin: session.username, roomChange: result.roomChange, timeChange: result.timeChange, setupCleared: result.setupCleared, detailChanges });
    }

    return NextResponse.json({
      success: true,
      booking: updatedBooking,
      ...(result.snackWarning && { warning: result.snackWarning }),
    });
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message, code: "VALIDATION_ERROR" }, { status: 400 });
    }
    if (err instanceof BookingNotFoundError) {
      return NextResponse.json({ error: err.message, code: "NOT_FOUND" }, { status: 404 });
    }
    if (err instanceof BookingConflictError) {
      return NextResponse.json(
        { error: err.message, code: "CONFLICT", conflicts: err.conflicts },
        { status: 409 }
      );
    }
    if (err instanceof StatusTransitionError) {
      return NextResponse.json({ error: err.message, code: "TRANSITION_ERROR" }, { status: 409 });
    }
    console.error("PATCH /api/admin/bookings/[id] error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการแก้ไขรายการจอง" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
    }

    const session = await getAdminSession(token);
    if (!session) {
      return NextResponse.json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
    }

    if (session.role !== "superadmin") {
      return NextResponse.json(
        { error: "สิทธิ์การลบรายการจองจำกัดเฉพาะผู้ดูแลระบบสูงสุด (Superadmin) เท่านั้น" },
        { status: 403 }
      );
    }

    const { id: bookingId } = await params;
    if (!bookingId || bookingId.length > 64) {
      return NextResponse.json({ error: "รหัสรายการจองไม่ถูกต้อง" }, { status: 400 });
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const deleted = await deleteBooking(db, bookingId, session.username);

    // Audit trail (Worker log only — no schema change): who deleted which booking.
    console.info(
      JSON.stringify({
        event: "booking_deleted",
        booking_id: bookingId,
        booking_code: deleted.booking_code,
        previous_status: deleted.status,
        admin_id: session.adminId,
        admin_username: session.username,
      })
    );

    return NextResponse.json({
      success: true,
      message: `ลบรายการจอง ${deleted.booking_code} เรียบร้อยแล้ว`,
    });
  } catch (err: any) {
    if (err instanceof BookingNotFoundError) {
      return NextResponse.json({ error: err.message, code: "NOT_FOUND" }, { status: 404 });
    }
    if (err instanceof StatusTransitionError) {
      return NextResponse.json({ error: err.message, code: "TRANSITION_ERROR" }, { status: 409 });
    }
    console.error("DELETE /api/admin/bookings/[id] error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการลบรายการจอง" }, { status: 500 });
  }
}
