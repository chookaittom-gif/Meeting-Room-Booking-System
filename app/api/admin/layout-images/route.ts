import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { uploadImageViaGasBridge } from "@/lib/gas-bridge";
import {
  deleteTableLayoutImage,
  getTableLayoutImages,
  setTableLayoutImage,
  VALID_TABLE_LAYOUTS,
} from "@/lib/layout-images";
import { TableLayout } from "@/lib/types";

async function authorize(req: NextRequest) {
  const token = req.cookies.get("admin_session")?.value;
  const session = token ? await getAdminSession(token) : null;
  if (!session) {
    return { ok: false as const, error: NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึง" }, { status: 401 }) };
  }
  if (session.role === "staff") {
    return {
      ok: false as const,
      error: NextResponse.json(
        { error: "สิทธิ์การเข้าถึงจำกัดเฉพาะผู้ดูแลระบบเท่านั้น" },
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

function isValidLayout(v: unknown): v is TableLayout {
  return typeof v === "string" && (VALID_TABLE_LAYOUTS as readonly string[]).includes(v);
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (!auth.ok) return auth.error;
    const images = await getTableLayoutImages(auth.db);
    return NextResponse.json(
      { success: true, images },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/admin/layout-images error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการโหลดภาพผังโต๊ะ" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (!auth.ok) return auth.error;

    const body = (await req.json().catch(() => null)) as {
      layout?: unknown;
      filename?: unknown;
      mimeType?: unknown;
      base64?: unknown;
    } | null;

    if (!body || !isValidLayout(body.layout)) {
      return NextResponse.json({ error: "รูปแบบผังโต๊ะไม่ถูกต้อง" }, { status: 400 });
    }
    if (
      typeof body.filename !== "string" ||
      typeof body.mimeType !== "string" ||
      typeof body.base64 !== "string"
    ) {
      return NextResponse.json({ error: "รูปแบบไฟล์ภาพไม่ถูกต้อง" }, { status: 400 });
    }

    const uploaded = await uploadImageViaGasBridge({
      folder: "layouts",
      filename: `layout_${body.layout}_${Date.now()}_${body.filename}`,
      mimeType: body.mimeType,
      base64: body.base64,
    });
    if (!uploaded.ok) {
      return NextResponse.json({ error: uploaded.error }, { status: 400 });
    }

    const images = await setTableLayoutImage(auth.db, body.layout, {
      file_id: uploaded.fileId,
      file_url: uploaded.fileUrl,
      name: uploaded.name,
    });

    return NextResponse.json({
      success: true,
      images,
      message: "อัปโหลดภาพตัวอย่างผังโต๊ะเรียบร้อยแล้ว",
    });
  } catch (err) {
    console.error("POST /api/admin/layout-images error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการอัปโหลดภาพผังโต๊ะ" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authorize(req);
    if (!auth.ok) return auth.error;

    const body = (await req.json().catch(() => null)) as { layout?: unknown } | null;
    if (!body || !isValidLayout(body.layout)) {
      return NextResponse.json({ error: "รูปแบบผังโต๊ะไม่ถูกต้อง" }, { status: 400 });
    }

    const images = await deleteTableLayoutImage(auth.db, body.layout);
    return NextResponse.json({
      success: true,
      images,
      message: "ลบภาพตัวอย่างผังโต๊ะเรียบร้อยแล้ว",
    });
  } catch (err) {
    console.error("DELETE /api/admin/layout-images error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการลบภาพผังโต๊ะ" }, { status: 500 });
  }
}
