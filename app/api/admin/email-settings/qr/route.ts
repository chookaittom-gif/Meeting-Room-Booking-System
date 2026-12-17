import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { saveEmailAndPaymentSettings, uploadImageViaGasBridge } from "@/lib/gas-bridge";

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
        { error: "เฉพาะ Superadmin เท่านั้นที่จัดการ QR Code รับโอนเงินได้" },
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

export async function POST(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (!auth.ok) return auth.error;

    const body = (await req.json().catch(() => null)) as {
      filename?: unknown;
      mimeType?: unknown;
      base64?: unknown;
    } | null;

    if (
      !body ||
      typeof body.filename !== "string" ||
      typeof body.mimeType !== "string" ||
      typeof body.base64 !== "string"
    ) {
      return NextResponse.json({ error: "รูปแบบไฟล์ภาพไม่ถูกต้อง" }, { status: 400 });
    }

    const uploaded = await uploadImageViaGasBridge({
      folder: "layouts",
      filename: `payment_qr_${Date.now()}_${body.filename}`,
      mimeType: body.mimeType,
      base64: body.base64,
    });
    if (!uploaded.ok) {
      return NextResponse.json({ error: uploaded.error }, { status: 400 });
    }

    const updated = await saveEmailAndPaymentSettings(auth.db, {
      bank_info: {
        qr_code_url: uploaded.fileUrl,
        qr_code_file_id: uploaded.fileId,
      },
    });

    return NextResponse.json({
      success: true,
      bank_info: updated.bank_info,
      message: "อัปโหลด QR Code รับโอนเงินเรียบร้อยแล้ว",
    });
  } catch (err) {
    console.error("POST /api/admin/email-settings/qr error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการอัปโหลด QR Code" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (!auth.ok) return auth.error;

    const updated = await saveEmailAndPaymentSettings(auth.db, {
      bank_info: {
        qr_code_url: "",
        qr_code_file_id: "",
      },
    });

    return NextResponse.json({
      success: true,
      bank_info: updated.bank_info,
      message: "ลบ QR Code รับโอนเงินเรียบร้อยแล้ว",
    });
  } catch (err) {
    console.error("DELETE /api/admin/email-settings/qr error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการลบ QR Code" }, { status: 500 });
  }
}
