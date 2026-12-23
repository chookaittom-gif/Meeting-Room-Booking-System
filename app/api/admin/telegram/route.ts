import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { AdminSession } from "@/lib/auth";
import { getAdminSession } from "@/lib/admin-session";
import {
  getTelegramStatus,
  getEncryptionSecret,
  verifyAndTest,
  saveTelegramConfig,
  clearTelegramConfig,
  setTelegramEnabled,
  sendTelegramTestPing,
  sendTelegramDailyApprovedSummary,
  sendTelegramMonthlyPdf,
} from "@/lib/telegram-service";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { renderReportPdf } from "@/lib/report-pdf";

const err = (error: string, status: number, code?: string) => NextResponse.json({ error, code }, { status });

async function sessionOf(req: NextRequest): Promise<AdminSession | null> {
  const token = req.cookies.get("admin_session")?.value;
  return token ? getAdminSession(token) : null;
}

// Mutations need a JSON content type: a cross-site HTML form cannot send one, and a cross-origin fetch with it needs CORS preflight.
const isJson = (req: NextRequest) => (req.headers.get("content-type") || "").includes("application/json");

export async function GET(req: NextRequest) {
  const session = await sessionOf(req);
  if (!session) return err("ไม่มีสิทธิ์เข้าถึง", 401);
  if (session.role !== "superadmin") return err("เฉพาะ Superadmin เท่านั้นที่จัดการการแจ้งเตือน Telegram ได้", 403);
  try {
    const status = await getTelegramStatus(await getD1Database());
    return NextResponse.json({ success: true, telegram: { ...status, can_edit: session.role === "superadmin" } });
  } catch (e) {
    console.error("GET /api/admin/telegram error:", e);
    return err("เกิดข้อผิดพลาดในการดึงการตั้งค่า", 500);
  }
}

// Save token + chat id (superadmin). Verifies with Telegram before anything is stored.
export async function PUT(req: NextRequest) {
  const session = await sessionOf(req);
  if (!session) return err("ไม่มีสิทธิ์เข้าถึง", 401);
  if (session.role !== "superadmin") return err("เฉพาะ Superadmin เท่านั้นที่ตั้งค่า Telegram ได้", 403);
  if (!isJson(req)) return err("รูปแบบคำขอไม่ถูกต้อง", 415);

  try {
    const body = ((await req.json().catch(() => null)) ?? {}) as any; // bad JSON -> 400 below
    const token = String(body.token ?? "").trim();
    const chatId = String(body.chat_id ?? "").trim();
    if (!/^\d{6,12}:[A-Za-z0-9_-]{30,50}$/.test(token)) return err("รูปแบบ Bot Token ไม่ถูกต้อง", 400, "VALIDATION_ERROR");
    if (!/^-?\d{5,20}$/.test(chatId)) return err("Chat ID ต้องเป็นตัวเลข (กลุ่มมักขึ้นต้นด้วย -100)", 400, "VALIDATION_ERROR");

    const secret = await getEncryptionSecret();
    if (!secret) return err("ยังไม่ได้ตั้งค่ากุญแจเข้ารหัสบนเซิร์ฟเวอร์", 400, "KEY_MISSING");

    const checked = await verifyAndTest(token, chatId, session.displayName || session.username);
    if (!checked.ok) return err(checked.error, 400, "TELEGRAM_ERROR");

    await saveTelegramConfig(await getD1Database(), token, chatId, checked.botUsername, secret);
    return NextResponse.json({ success: true, bot_username: checked.botUsername, message: "ตรวจสอบและบันทึกการตั้งค่า Telegram สำเร็จ" });
  } catch (e) {
    console.error("PUT /api/admin/telegram error:", e instanceof Error ? e.name : "unknown"); // message may contain the token URL
    return err("เกิดข้อผิดพลาดในการบันทึกการตั้งค่า", 500);
  }
}

// Toggle on/off (superadmin only)
export async function PATCH(req: NextRequest) {
  const session = await sessionOf(req);
  if (!session) return err("ไม่มีสิทธิ์เข้าถึง", 401);
  if (session.role !== "superadmin") return err("เฉพาะ Superadmin เท่านั้นที่จัดการการแจ้งเตือน Telegram ได้", 403);
  if (!isJson(req)) return err("รูปแบบคำขอไม่ถูกต้อง", 415);
  try {
    const body = ((await req.json().catch(() => null)) ?? {}) as any; // bad JSON -> 400 below
    if (typeof body.enabled !== "boolean") return err("ค่า enabled ต้องเป็น boolean", 400, "VALIDATION_ERROR");
    const db = await getD1Database();
    if (!(await getTelegramStatus(db)).configured) return err("ยังไม่ได้ตั้งค่า Telegram", 400, "NOT_CONFIGURED");
    await setTelegramEnabled(db, body.enabled);
    return NextResponse.json({ success: true, enabled: body.enabled, message: body.enabled ? "เปิดการแจ้งเตือน Telegram แล้ว" : "ปิดการแจ้งเตือน Telegram แล้ว" });
  } catch (e) {
    console.error("PATCH /api/admin/telegram error:", e);
    return err("เกิดข้อผิดพลาดในการบันทึกการตั้งค่า", 500);
  }
}

// Test ping or manual daily summary trigger (superadmin only)
export async function POST(req: NextRequest) {
  const session = await sessionOf(req);
  if (!session) return err("ไม่มีสิทธิ์เข้าถึง", 401);
  if (session.role !== "superadmin") return err("เฉพาะ Superadmin เท่านั้นที่จัดการการแจ้งเตือน Telegram ได้", 403);
  if (!isJson(req)) return err("รูปแบบคำขอไม่ถูกต้อง", 415);

  const body = ((await req.json().catch(() => null)) ?? {}) as { action?: string };
  const db = await getD1Database();

  if (body.action === "daily_summary") {
    const status = await getTelegramStatus(db);
    if (!status.configured || !status.enabled || status.decrypt_failed) {
      return err("ยังไม่ได้ตั้งค่า หรือปิดการแจ้งเตือน Telegram อยู่", 400);
    }
    const res = await sendTelegramDailyApprovedSummary(db, new Date(), undefined, { fallbackMockup: true });
    if (!res.success) return err(res.error || "ไม่สามารถส่งสรุปประจำวันได้", 400);
    if (res.isMockup) {
      return NextResponse.json({
        success: true,
        sent: res.sent,
        count: res.count,
        isMockup: true,
        message: `วันนี้ไม่มีรายการอนุมัติ — ส่งตัวอย่างสรุปประจำวัน (Mockup ${res.count} รายการ) เข้า Telegram สำเร็จแล้ว`,
      });
    }
    if (res.count === 0) {
      return NextResponse.json({
        success: true,
        sent: res.sent,
        count: 0,
        message: "วันนี้ไม่มีรายการอนุมัติ — ส่งแจ้งเตือนรายการค้างอนุมัติวันนี้เข้า Telegram สำเร็จแล้ว",
      });
    }
    return NextResponse.json({
      success: true,
      sent: res.sent,
      count: res.count,
      message: `ส่งสรุปรายการจองวันนี้ (${res.count} รายการ) เข้า Telegram สำเร็จแล้ว`,
    });
  }

  if (body.action === "monthly_pdf") {
    const res = await sendTelegramMonthlyPdf(
      db,
      async (month) => renderReportPdf((( await getCloudflareContext()).env as { BROWSER?: unknown }).BROWSER, month),
      new Date(),
      undefined,
      { test: true }
    );
    if (!res.success) return err(res.error || "ไม่สามารถส่งไฟล์รายงานได้", 400);
    if (res.skipped) return err("ยังไม่ได้ตั้งค่า หรือปิดการแจ้งเตือน Telegram อยู่", 400);
    return NextResponse.json({ success: true, message: "ส่งไฟล์ PDF รายงานเดือนนี้เข้า Telegram สำเร็จแล้ว" });
  }

  const result = await sendTelegramTestPing(db, session.displayName || session.username);
  if (!result.success) return err(result.error || "ไม่สามารถส่งข้อความทดสอบได้", 400);
  return NextResponse.json({ success: true, message: "ส่งข้อความตัวอย่างเข้า Telegram สำเร็จแล้ว (จองใหม่, เปลี่ยนห้อง, สรุปรายวัน, สรุปรายเดือน)" });
}

// Remove token + chat id (superadmin)
export async function DELETE(req: NextRequest) {
  const session = await sessionOf(req);
  if (!session) return err("ไม่มีสิทธิ์เข้าถึง", 401);
  if (session.role !== "superadmin") return err("เฉพาะ Superadmin เท่านั้นที่ลบการตั้งค่า Telegram ได้", 403);
  if (!isJson(req)) return err("รูปแบบคำขอไม่ถูกต้อง", 415);
  await clearTelegramConfig(await getD1Database());
  return NextResponse.json({ success: true, message: "ลบการตั้งค่า Telegram แล้ว" });
}
