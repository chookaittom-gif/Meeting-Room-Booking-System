import { NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getEffectiveFoodCatalog } from "@/lib/food-catalog";

export async function GET() {
  try {
    const db = await getD1Database();
    const catalog = await getEffectiveFoodCatalog(db);
    return NextResponse.json(
      { catalog },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/food-catalog error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการโหลดรายการอาหาร" },
      { status: 500 }
    );
  }
}
