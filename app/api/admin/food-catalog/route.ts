import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";
import { FOOD_CATALOG } from "@/lib/types";
import {
  FoodCatalogValidationError,
  getEffectiveFoodCatalog,
  resetFoodCatalogOverrides,
  saveFoodCatalogOverrides,
} from "@/lib/food-catalog";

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

    const catalog = await getEffectiveFoodCatalog(auth.db);
    return NextResponse.json(
      { success: true, catalog, defaults: FOOD_CATALOG },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/admin/food-catalog error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการโหลดรายการราคาอาหาร" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await authorizeAdminOrSuperadmin(req);
    if (!auth.ok) return auth.error;

    const body = (await req.json().catch(() => null)) as { items?: unknown } | null;
    const catalog = await saveFoodCatalogOverrides(auth.db, body?.items);
    return NextResponse.json({
      success: true,
      catalog,
      message: "บันทึกราคาอาหารเรียบร้อยแล้ว",
    });
  } catch (err) {
    if (err instanceof FoodCatalogValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("PUT /api/admin/food-catalog error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการบันทึกราคาอาหาร" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authorizeAdminOrSuperadmin(req);
    if (!auth.ok) return auth.error;

    const catalog = await resetFoodCatalogOverrides(auth.db);
    return NextResponse.json({
      success: true,
      catalog,
      message: "คืนค่าราคาอาหารมาตรฐานเรียบร้อยแล้ว",
    });
  } catch (err) {
    console.error("DELETE /api/admin/food-catalog error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการคืนค่าราคาอาหาร" },
      { status: 500 }
    );
  }
}
