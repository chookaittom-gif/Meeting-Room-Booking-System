import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getEmailAndPaymentSettings, uploadImageViaGasBridge } from "@/lib/gas-bridge";
import { attachGroupMenus, bookingGrandTotal, ROOM_NAMES, sendLinePaymentSlipNotification } from "@/lib/line-service";
import { sendTelegramPaymentSlipNotification } from "@/lib/telegram-service";
import { isValidThaiTaxId, PaymentStatus } from "@/lib/types";
import { paymentDeadlineText } from "@/lib/email-service";
import { clientIdOf, hashClientKey, takeAttempt } from "@/lib/rate-limit";

const TOKEN_RE = /^[0-9a-f]{32,128}$/i;
const MAX_SLIP_UPLOADS_PER_HOUR = 30;

interface LeadBookingRow {
  id: string;
  booking_code: string;
  room_id: string;
  activity_name: string;
  organization_name: string | null;
  coordinator_name: string;
  coordinator_email: string | null;
  meeting_type: string;
  starts_at: number;
  ends_at: number;
  status: string;
  total_price_thb: number;
  room_fee_thb: number;
  deposit_thb: number;
  days_total: number;
  booking_group_id: string | null;
  invoice_requested: number;
  invoice_name: string | null;
  invoice_address: string | null;
  invoice_tax_id: string | null;
  invoice_branch: string | null;
  payment_status: PaymentStatus;
  payment_slip_url: string | null;
  payment_slip_uploaded_at: number | null;
  payment_note: string | null;
  payment_verified_at: number | null;
  payment_method: string | null;
  group_food_total_thb?: number;
}

async function findApprovedLeadByToken(db: D1Database, token: string): Promise<LeadBookingRow | null> {
  if (!TOKEN_RE.test(token)) return null;
  const row = await db
    // Multi-day: the lead (day-1) row points booking_group_id at its own id; single-day rows are NULL
    .prepare("SELECT * FROM bookings WHERE payment_token = ? AND (booking_group_id IS NULL OR booking_group_id = id)")
    .bind(token)
    .first<LeadBookingRow>();
  if (!row || row.status !== "approved") return null;
  await attachGroupMenus(db, row);
  return row;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const b = await findApprovedLeadByToken(db, token);
    if (!b) {
      return NextResponse.json(
        { error: "ไม่พบลิงก์ชำระเงิน หรือคำขอจองนี้ยังไม่ได้รับการอนุมัติ" },
        { status: 404 }
      );
    }

    const { bank_info } = await getEmailAndPaymentSettings(db);
    const approved = await db
      .prepare("SELECT changed_at FROM booking_status_history WHERE booking_id = ? AND to_status = 'approved' ORDER BY rowid LIMIT 1")
      .bind(b.id)
      .first<{ changed_at: number }>();
    const days = b.days_total || 1;
    const foodTotal = b.group_food_total_thb ?? b.total_price_thb * days;
    const roomTotal = (b.room_fee_thb || 0) * days;
    const grandTotal = bookingGrandTotal(b);

    return NextResponse.json(
      {
        booking: {
          booking_code: b.booking_code,
          room_id: b.room_id,
          room_name: ROOM_NAMES[b.room_id] || b.room_id,
          activity_name: b.activity_name,
          organization_name: b.organization_name,
          coordinator_name: b.coordinator_name,
          starts_at: b.starts_at,
          ends_at: b.ends_at,
          days_total: days,
          room_total_thb: roomTotal,
          food_total_thb: foodTotal,
          grand_total_thb: grandTotal,
          deposit_thb: b.deposit_thb || 0,
          invoice_requested: Boolean(b.invoice_requested),
          invoice_name: b.invoice_name || "",
          invoice_address: b.invoice_address || "",
          invoice_tax_id: b.invoice_tax_id || "",
          invoice_branch: b.invoice_branch || "",
          payment_status: b.payment_status || "unpaid",
          payment_slip_url: b.payment_slip_url,
          payment_slip_uploaded_at: b.payment_slip_uploaded_at,
          payment_note: b.payment_note || "",
          payment_verified_at: b.payment_verified_at,
          payment_method: b.payment_method === "cash" ? "cash" : "transfer",
          deadline_text: paymentDeadlineText(b.starts_at, b.meeting_type, approved ? approved.changed_at * 1000 : undefined, b.payment_method === "cash"),
        },
        bank_info,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/payments/[token] error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการโหลดข้อมูลการชำระเงิน" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const attempt = await takeAttempt(
      db,
      `slip_up:${await hashClientKey(clientIdOf(req.headers))}`,
      3600
    );
    if (attempt.count > MAX_SLIP_UPLOADS_PER_HOUR) {
      return NextResponse.json(
        { error: "ส่งข้อมูลบ่อยเกินไป กรุณารอสักครู่" },
        { status: 429, headers: { "Retry-After": String(attempt.retryAfterSec) } }
      );
    }

    const b = await findApprovedLeadByToken(db, token);
    if (!b) {
      return NextResponse.json(
        { error: "ไม่พบลิงก์ชำระเงิน หรือคำขอจองนี้ยังไม่ได้รับการอนุมัติ" },
        { status: 404 }
      );
    }

    if (b.payment_status === "verified") {
      return NextResponse.json(
        { error: "รายการนี้ได้รับการยืนยันรับชำระเงินแล้ว ไม่สามารถอัปโหลดสลิปซ้ำได้" },
        { status: 409 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      filename?: unknown;
      mimeType?: unknown;
      base64?: unknown;
      payment_note?: unknown;
      wants_invoice?: unknown;
      invoice_name?: unknown;
      invoice_address?: unknown;
      invoice_tax_id?: unknown;
      invoice_branch?: unknown;
    } | null;

    const isCash = b.payment_method === "cash"; // cash: receipt details only, no slip
    if (
      !body ||
      (!isCash && (typeof body.filename !== "string" || typeof body.mimeType !== "string" || typeof body.base64 !== "string"))
    ) {
      return NextResponse.json({ error: "กรุณาแนบรูปภาพสลิปการโอนเงิน" }, { status: 400 });
    }

    const paymentNote =
      typeof body.payment_note === "string" ? body.payment_note.trim().slice(0, 500) : "";

    let invoiceRequested = b.invoice_requested ? 1 : 0;
    let invoiceName = b.invoice_name;
    let invoiceAddress = b.invoice_address;
    let invoiceTaxId = b.invoice_tax_id;
    let invoiceBranch = b.invoice_branch;

    if (typeof body.wants_invoice === "boolean") {
      if (body.wants_invoice) {
        const name = typeof body.invoice_name === "string" ? body.invoice_name.trim() : "";
        const address = typeof body.invoice_address === "string" ? body.invoice_address.trim() : "";
        const taxId =
          typeof body.invoice_tax_id === "string" ? body.invoice_tax_id.replace(/[-\s]/g, "") : "";
        const branch = typeof body.invoice_branch === "string" ? body.invoice_branch.trim() : "";
        if (!name || name.length > 200 || !address || address.length > 500) {
          return NextResponse.json(
            { error: "กรุณากรอกชื่อและที่อยู่สำหรับออกใบเสร็จให้ครบถ้วน" },
            { status: 400 }
          );
        }
        if (!isValidThaiTaxId(taxId)) {
          return NextResponse.json(
            { error: "เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง (ต้องเป็นตัวเลข 13 หลัก)" },
            { status: 400 }
          );
        }
        invoiceRequested = 1;
        invoiceName = name;
        invoiceAddress = address;
        invoiceTaxId = taxId;
        invoiceBranch = branch ? branch.slice(0, 100) : null;
      } else {
        invoiceRequested = 0;
        invoiceName = null;
        invoiceAddress = null;
        invoiceTaxId = null;
        invoiceBranch = null;
      }
    }

    if (isCash) {
      await db
        .prepare(
          "UPDATE bookings SET payment_note = ?, invoice_requested = ?, invoice_name = ?, invoice_address = ?, invoice_tax_id = ?, invoice_branch = ?, updated_at = ? WHERE id = ?"
        )
        .bind(paymentNote || null, invoiceRequested, invoiceName, invoiceAddress, invoiceTaxId, invoiceBranch, Math.floor(Date.now() / 1000), b.id)
        .run();
      // Tell admins about the first receipt request only; later edits stay quiet.
      // A submit without "ต้องการใบเสร็จ" must not use up that one alert.
      const first = invoiceRequested && await db
        .prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES (?, '1', ?)")
        .bind(`cash_receipt_notified:${b.id}`, Math.floor(Date.now() / 1000))
        .run();
      if (first && first.meta?.changes) {
        await Promise.allSettled([
          sendLinePaymentSlipNotification(db, b.id),
          sendTelegramPaymentSlipNotification(db, b.id),
        ]);
      }
      return NextResponse.json({ success: true, message: "บันทึกข้อมูลใบเสร็จเรียบร้อยแล้ว", payment_status: b.payment_status || "unpaid" });
    }

    const uploaded = await uploadImageViaGasBridge({
      folder: "slips",
      filename: `${b.booking_code}_slip_${Date.now()}_${body.filename}`,
      mimeType: body.mimeType as string,
      base64: body.base64 as string,
    });

    if (!uploaded.ok) {
      return NextResponse.json({ error: uploaded.error }, { status: 400 });
    }

    const now = Math.floor(Date.now() / 1000);
    // Re-check in the write: the upload takes time, and the booking may be cancelled or verified meanwhile
    const saved = await db
      .prepare(
        `UPDATE bookings SET
           payment_status = 'submitted',
           payment_slip_file_id = ?,
           payment_slip_url = ?,
           payment_slip_uploaded_at = ?,
           payment_note = ?,
           invoice_requested = ?,
           invoice_name = ?,
           invoice_address = ?,
           invoice_tax_id = ?,
           invoice_branch = ?,
           updated_at = ?
         WHERE id = ? AND status = 'approved' AND COALESCE(payment_status, '') != 'verified'`
      )
      .bind(
        uploaded.fileId,
        uploaded.fileUrl,
        now,
        paymentNote || null,
        invoiceRequested,
        invoiceName,
        invoiceAddress,
        invoiceTaxId,
        invoiceBranch,
        now,
        b.id
      )
      .run();
    if (!saved.meta?.changes) {
      return NextResponse.json({ error: "สถานะการจองเปลี่ยนไปแล้ว กรุณาติดต่อเจ้าหน้าที่" }, { status: 409 });
    }

    // Notify admin channels (non-blocking: upload succeeds even if notification fails)
    await Promise.allSettled([
      sendLinePaymentSlipNotification(db, b.id),
      sendTelegramPaymentSlipNotification(db, b.id),
    ]).catch((err) => console.error("Slip notification error:", err));

    return NextResponse.json({
      success: true,
      message: "ส่งหลักฐานการชำระเงินเรียบร้อยแล้ว เจ้าหน้าที่จะตรวจสอบและยืนยันกลับอีกครั้ง",
      payment_status: "submitted",
      payment_slip_url: uploaded.fileUrl,
      payment_slip_uploaded_at: now,
    });
  } catch (err) {
    console.error("POST /api/payments/[token] error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการส่งสลิปโอนเงิน" }, { status: 500 });
  }
}
