import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { ROOM_FEE_CATALOG } from "@/lib/types";
import {
  RoomFeeValidationError,
  getEffectiveRoomFeeCatalog,
  resetRoomFeeOverrides,
  saveRoomFeeOverrides,
} from "@/lib/room-fees";

async function authorizeAdminOrSuperadmin(req: NextRequest) {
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

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeAdminOrSuperadmin(req);
    if (!auth.ok) return auth.error;

    const catalog = await getEffectiveRoomFeeCatalog(auth.db);
    return NextResponse.json(
      { success: true, catalog, defaults: ROOM_FEE_CATALOG },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/admin/room-fees error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการโหลดอัตราค่าห้องประชุม" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await authorizeAdminOrSuperadmin(req);
    if (!auth.ok) return auth.error;

    const body = (await req.json().catch(() => null)) as { rooms?: unknown } | null;
    const catalog = await saveRoomFeeOverrides(auth.db, body?.rooms);
    return NextResponse.json({
      success: true,
      catalog,
      message: "บันทึกราคาค่าห้องเรียบร้อยแล้ว",
    });
  } catch (err) {
    if (err instanceof RoomFeeValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("PUT /api/admin/room-fees error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการบันทึกราคาค่าห้อง" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authorizeAdminOrSuperadmin(req);
    if (!auth.ok) return auth.error;

    const catalog = await resetRoomFeeOverrides(auth.db);
    return NextResponse.json({
      success: true,
      catalog,
      message: "คืนค่าราคาค่าห้องมาตรฐานเรียบร้อยแล้ว",
    });
  } catch (err) {
    console.error("DELETE /api/admin/room-fees error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการคืนค่าราคาค่าห้อง" },
      { status: 500 }
    );
  }
}
