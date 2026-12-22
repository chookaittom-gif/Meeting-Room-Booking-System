import { sendSampleEmails } from "@/lib/email-samples";
import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import {
  formatBankHtml,
  formatBankText,
  renderEmailShell,
} from "@/lib/email-service";
import {
  getActiveEmailProvider,
  getEmailAndPaymentSettings,
  getGasBridgeConfig,
  saveEmailAndPaymentSettings,
  sendEmailViaGasBridge,
} from "@/lib/gas-bridge";
import { isValidEmail } from "@/lib/types";

async function authorize(req: NextRequest) {
  const token = req.cookies.get("admin_session")?.value;
  const session = token ? await getAdminSession(token) : null;
  if (!session) {
    return { ok: false as const, error: NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 401 }) };
  }
  if (session.role !== "superadmin") {
    return {
      ok: false as const,
      error: NextResponse.json(
        { error: "เฉพาะ Superadmin เท่านั้นที่จัดการการตั้งค่าอีเมลและบัญชีรับโอนเงินได้" },
        { status: 403 }
      ),
    };
  }
  const db = await getD1Database();
  if (!db) {
    return {
      ok: false as const,
      error: NextResponse.json({ error: "ฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 }),
    };
  }
  return { ok: true as const, session, db };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (!auth.ok) return auth.error;

    const [provider, driveCfg, settings] = await Promise.all([
      getActiveEmailProvider(),
      getGasBridgeConfig(),
      getEmailAndPaymentSettings(auth.db),
    ]);

    return NextResponse.json({
      success: true,
      configured: Boolean(provider),
      provider,
      drive_configured: Boolean(driveCfg),
      email_notify_enabled: settings.email_notify_enabled,
      bank_info: settings.bank_info,
    });
  } catch (err) {
    console.error("GET /api/admin/email-settings error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการโหลดการตั้งค่าอีเมล" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (!auth.ok) return auth.error;

    const body = (await req.json().catch(() => null)) as {
      email_notify_enabled?: unknown;
      bank_info?: Record<string, unknown>;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "รูปแบบข้อมูลไม่ถูกต้อง" }, { status: 400 });
    }

    const patch: {
      email_notify_enabled?: boolean;
      bank_info?: {
        bank_name?: string;
        account_name?: string;
        account_number?: string;
        note?: string;
        qr_code_url?: string;
        qr_code_file_id?: string;
      };
    } = {};

    if (body.email_notify_enabled !== undefined) {
      if (typeof body.email_notify_enabled !== "boolean") {
        return NextResponse.json({ error: "email_notify_enabled ต้องเป็น boolean" }, { status: 400 });
      }
      patch.email_notify_enabled = body.email_notify_enabled;
    }

    if (body.bank_info !== undefined) {
      if (!body.bank_info || typeof body.bank_info !== "object") {
        return NextResponse.json({ error: "รูปแบบข้อมูลบัญชีธนาคารไม่ถูกต้อง" }, { status: 400 });
      }
      patch.bank_info = {
        bank_name: typeof body.bank_info.bank_name === "string" ? body.bank_info.bank_name : undefined,
        account_name: typeof body.bank_info.account_name === "string" ? body.bank_info.account_name : undefined,
        account_number: typeof body.bank_info.account_number === "string" ? body.bank_info.account_number : undefined,
        note: typeof body.bank_info.note === "string" ? body.bank_info.note : undefined,
        qr_code_url: typeof body.bank_info.qr_code_url === "string" ? body.bank_info.qr_code_url : undefined,
        qr_code_file_id: typeof body.bank_info.qr_code_file_id === "string" ? body.bank_info.qr_code_file_id : undefined,
      };
    }

    const updated = await saveEmailAndPaymentSettings(auth.db, patch);
    return NextResponse.json({
      success: true,
      email_notify_enabled: updated.email_notify_enabled,
      bank_info: updated.bank_info,
      message: "บันทึกการตั้งค่าอีเมลและบัญชีโอนเงินเรียบร้อยแล้ว",
    });
  } catch (err) {
    console.error("PATCH /api/admin/email-settings error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการบันทึกการตั้งค่า" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (!auth.ok) return auth.error;

    const body = (await req.json().catch(() => null)) as { to?: unknown; sample?: unknown } | null;
    const to = typeof body?.to === "string" ? body.to.trim() : "";
    if (!to || !isValidEmail(to)) {
      return NextResponse.json({ error: "กรุณาระบุอีเมลปลายทางที่ถูกต้อง" }, { status: 400 });
    }

    if (body?.sample === true) {
      const results = await sendSampleEmails(auth.db, to, req.nextUrl.origin);
      const sent = results.filter((r) => r.ok).length;
      if (sent < results.length) {
        const reason = results.find((r) => !r.ok)?.error || "ยังไม่ได้ตั้งค่าบริการส่งอีเมล";
        return NextResponse.json({ success: false, error: `ส่งได้ ${sent}/${results.length} ฉบับ: ${reason}` }, { status: 400 });
      }
      return NextResponse.json({ success: true, message: `ส่งอีเมลตัวอย่าง ${sent} ฉบับไปยัง ${to} แล้ว` });
    }

    const settings = await getEmailAndPaymentSettings(auth.db);
    const senderLabel = auth.session.displayName || auth.session.username;
    const bankHtml = formatBankHtml(settings.bank_info);
    const bankText = formatBankText(settings.bank_info);
    const htmlBody = renderEmailShell(
      "ทดสอบระบบส่งอีเมล",
      "ทดสอบการแสดงผล",
      `<p>สวัสดีครับ</p>
      <p>นี่คืออีเมลทดสอบจาก <strong>ระบบจองห้องประชุม ม.สวนดุสิต ศูนย์การศึกษาลำปาง</strong> โดยผู้ดูแลระบบ (${senderLabel})</p>
      ${bankHtml || `<p style="font-size:13px;color:#71717a;">(ยังไม่ได้ตั้งค่าข้อมูลบัญชีหรือ QR Code รับโอนเงิน)</p>`}`
    );
    const textBody = `ทดสอบส่งอีเมลสำเร็จโดย ${senderLabel}${bankText}`;

    const res = await sendEmailViaGasBridge({
      to,
      subject: "[ทดสอบ] ระบบส่งอีเมล ระบบจองห้องประชุม ม.สวนดุสิต ศูนย์ลำปาง",
      textBody,
      htmlBody,
    });

    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: res.error || "ไม่สามารถส่งอีเมลทดสอบได้" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `ส่งอีเมลทดสอบไปยัง ${to} สำเร็จแล้ว!`,
    });
  } catch (err) {
    console.error("POST /api/admin/email-settings error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการส่งอีเมลทดสอบ" }, { status: 500 });
  }
}
