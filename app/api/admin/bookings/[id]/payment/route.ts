import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { ensurePaymentToken, sendPaymentVerifiedEmail } from "@/lib/email-service";
import { sendLinePaymentSlipNotification, SITE_URL } from "@/lib/line-service";
import { sendTelegramPaymentVerifiedNotification } from "@/lib/telegram-service";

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
    const trimmedNote = typeof body.payment_note === "string" ? body.payment_note.trim().slice(0, 500) : "";
    const note = trimmedNote || null;
    const now = Math.floor(Date.now() / 1000);
    const verifiedAt = body.payment_status === "verified" ? now : null;

    // Only a real change into "verified" updates the row, so a repeated or concurrent confirm sends nothing twice
    const onlyIfChanged = body.payment_status === "verified" ? " AND COALESCE(payment_status, '') != 'verified'" : "";

    // A slip-rejection reason must not outlive the rejection: the booker sees this note
    const saved = await db
      .prepare(
        `UPDATE bookings SET
           payment_status = ?,
           payment_note = COALESCE(?, CASE WHEN payment_status = 'rejected' THEN NULL ELSE payment_note END),
           payment_verified_at = ?,
           payment_verified_by = ?,
           updated_at = ?
         WHERE id = ?${onlyIfChanged}`
      )
      .bind(
        body.payment_status,
        note,
        verifiedAt,
        session.adminId, // also records who rejected (payment_verified_at stays null)
        now,
        leadId
      )
      .run();

    // Already confirmed earlier: answer with what is stored, not with what was just ignored
    if (body.payment_status === "verified" && !saved.meta?.changes) {
      const stored = await db
        .prepare("SELECT payment_note, payment_verified_at FROM bookings WHERE id = ?")
        .bind(leadId)
        .first<{ payment_note: string | null; payment_verified_at: number | null }>();
      return NextResponse.json({ success: true, payment_status: "verified", ...stored, message: "ยืนยันรับชำระเงินเรียบร้อยแล้ว" });
    }

    if (body.payment_status === "verified") {
      const lead = await db.prepare("SELECT status FROM bookings WHERE id = ?").bind(leadId).first<{ status: string }>();
      // A cancelled or pending booking must not be told it is confirmed
      if (lead?.status === "approved") {
        // A failed notice never undoes the confirmation
        await Promise.allSettled([
          sendPaymentVerifiedEmail(db, leadId, req.nextUrl?.origin),
          sendLinePaymentSlipNotification(db, leadId, true),
          sendTelegramPaymentVerifiedNotification(db, leadId),
        ]);
      }
    }

    return NextResponse.json({
      success: true,
      payment_status: body.payment_status,
      payment_note: note,
      payment_verified_at: verifiedAt,
      message:
        body.payment_status === "verified"
          ? "ยืนยันรับชำระเงินเรียบร้อยแล้ว"
          : "บันทึกคำขอสลิปใหม่แล้ว",
    });
  } catch (err) {
    console.error("PATCH /api/admin/bookings/[id]/payment error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการอัปเดตสถานะการชำระเงิน" }, { status: 500 });
  }
}

export async function POST(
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
    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const target = await db
      .prepare("SELECT id, booking_group_id FROM bookings WHERE id = ?")
      .bind(id)
      .first<{ id: string; booking_group_id: string | null }>();
    if (!target) {
      return NextResponse.json({ error: "ไม่พบข้อมูลการจอง" }, { status: 404 });
    }

    const leadId = target.booking_group_id ?? target.id;
    const lead = await db
      .prepare("SELECT status FROM bookings WHERE id = ?")
      .bind(leadId)
      .first<{ status: string }>();
    if (!lead || lead.status !== "approved") {
      return NextResponse.json(
        { error: "สร้างลิงก์ชำระเงินได้เฉพาะรายการที่อนุมัติแล้วเท่านั้น" },
        { status: 400 }
      );
    }

    const dueRow = await db
      .prepare(
        "SELECT COALESCE(SUM(room_fee_thb), 0) + COALESCE(SUM(total_price_thb), 0) + COALESCE(MAX(deposit_thb), 0) AS due FROM bookings WHERE id = ? OR booking_group_id = ?"
      )
      .bind(leadId, leadId)
      .first<{ due: number }>();
    if ((dueRow?.due ?? 0) <= 0) {
      return NextResponse.json(
        { error: "รายการนี้ไม่มีค่าใช้จ่ายที่ต้องชำระ" },
        { status: 400 }
      );
    }

    const paymentToken = await ensurePaymentToken(db, leadId);
    const origin = req.nextUrl?.origin;
    const baseUrl = origin && origin.startsWith("https://") ? origin : origin || SITE_URL;
    const payUrl = `${baseUrl}/pay?token=${encodeURIComponent(paymentToken)}`;

    return NextResponse.json({
      success: true,
      payment_token: paymentToken,
      pay_url: payUrl,
    });
  } catch (err) {
    console.error("POST /api/admin/bookings/[id]/payment error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการสร้างลิงก์ชำระเงิน" }, { status: 500 });
  }
}
