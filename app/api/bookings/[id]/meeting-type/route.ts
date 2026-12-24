import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import {
  updateBookingMeetingType,
  StatusTransitionError,
  ValidationError,
  BookingNotFoundError,
} from "@/lib/booking-service";
import type { MeetingType } from "@/lib/types";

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
        { error: "บัญชีระดับเจ้าหน้าที่ (Staff) ไม่มีสิทธิ์เปลี่ยนประเภทงาน" },
        { status: 403 }
      );
    }

    const { id: bookingId } = await params;
    const body = ((await req.json().catch(() => null)) ?? {}) as { meeting_type?: string }; // bad JSON or `null` -> 400 below
    if (typeof body.meeting_type !== "string" || !body.meeting_type) {
      return NextResponse.json({ error: "จำเป็นต้องระบุ meeting_type", code: "VALIDATION_ERROR" }, { status: 400 });
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const result = await updateBookingMeetingType(db, bookingId, body.meeting_type as MeetingType, session.adminId);

    return NextResponse.json({
      success: true,
      message: "เปลี่ยนประเภทงานและคำนวณค่าห้อง/เงินมัดจำใหม่แล้ว",
      ...result,
    });
  } catch (err: any) {
    if (err instanceof BookingNotFoundError) {
      return NextResponse.json({ error: err.message, code: "NOT_FOUND" }, { status: 404 });
    }
    if (err instanceof StatusTransitionError) {
      return NextResponse.json({ error: err.message, code: "TRANSITION_ERROR" }, { status: 409 });
    }
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message, code: "VALIDATION_ERROR" }, { status: 400 });
    }
    console.error("Booking meeting-type update error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการเปลี่ยนประเภทงาน" }, { status: 500 });
  }
}
