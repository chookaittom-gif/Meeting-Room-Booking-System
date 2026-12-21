import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { getAdminBookingsPage, getAdminCalendarBookings } from "@/lib/admin-bookings";

export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนทำรายการ" }, { status: 401 });
    }

    const session = await getAdminSession(token);
    if (!session) {
      return NextResponse.json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const searchParams = new URL(req.url).searchParams;
    if (searchParams.get("view") === "calendar") {
      const cal = await getAdminCalendarBookings(db, searchParams);
      if ("error" in cal) {
        return NextResponse.json({ error: cal.error }, { status: cal.status });
      }
      return NextResponse.json({ success: true, bookings: cal.bookings });
    }

    const data = await getAdminBookingsPage(db, searchParams);
    return NextResponse.json({ success: true, ...data });
  } catch (err: any) {
    console.error("Admin bookings query error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการดึงข้อมูลรายการจอง" }, { status: 500 });
  }
}
