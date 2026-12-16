import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.cookies.get("admin_session")?.value;
    const session = token ? await getAdminSession(token) : null;
    if (!session) {
      return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 401 });
    }
    if (session.role === "staff") {
      return NextResponse.json(
        { error: "สิทธิ์การเข้าถึงจำกัดเฉพาะผู้ดูแลระบบเท่านั้น" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = (await req.json().catch(() => null)) as {
      payment_status?: unknown;
      payment_note?: unknown;
    } | null;

    if (body?.payment_status !== "verified" && body?.payment_status !== "rejected") {
      return NextResponse.json(
        { error: "สถานะการชำระเงินต้องเป็น verified หรือ rejected เท่านั้น" },
        { status: 400 }
      );
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const target = await db
      .prepare("SELECT id, booking_group_id, status FROM bookings WHERE id = ?")
      .bind(id)
      .first<{ id: string; booking_group_id: string | null; status: string }>();
    if (!target) {
      return NextResponse.json({ error: "ไม่พบข้อมูลการจอง" }, { status: 404 });
    }

    const leadId = target.booking_group_id ?? target.id;
    const note = typeof body.payment_note === "string" ? body.payment_note.trim().slice(0, 500) : null;
    const now = Math.floor(Date.now() / 1000);

    await db
      .prepare(
        `UPDATE bookings SET
           payment_status = ?,
           payment_note = COALESCE(?, payment_note),
           payment_verified_at = ?,
           payment_verified_by = ?,
           updated_at = ?
         WHERE id = ?`
      )
      .bind(
        body.payment_status,
        note,
        body.payment_status === "verified" ? now : null,
        body.payment_status === "verified" ? session.adminId : null,
        now,
        leadId
      )
      .run();

    return NextResponse.json({
      success: true,
      payment_status: body.payment_status,
      message:
        body.payment_status === "verified"
          ? "ยืนยันรับชำระเงินเรียบร้อยแล้ว"
          : "แจ้งให้ผู้จองแนบสลิปใหม่เรียบร้อยแล้ว",
    });
  } catch (err) {
    console.error("PATCH /api/admin/bookings/[id]/payment error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการอัปเดตสถานะการชำระเงิน" }, { status: 500 });
  }
}
