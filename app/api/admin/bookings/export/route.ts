import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { getAdminBookingsForExport } from "@/lib/admin-bookings";
import { bookingsToCsv } from "@/lib/booking-csv";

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
    // The file carries contact details, so food staff can view the list but not download it.
    if (session.role !== "superadmin" && session.role !== "admin") {
      return NextResponse.json({ error: "สิทธิ์การเข้าถึงจำกัดเฉพาะผู้ดูแลระบบเท่านั้น" }, { status: 403 });
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const bookings = await getAdminBookingsForExport(db, new URL(req.url).searchParams);
    const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

    return new NextResponse(bookingsToCsv(bookings), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bookings-${today}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Admin bookings export error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการส่งออกข้อมูล" }, { status: 500 });
  }
}
