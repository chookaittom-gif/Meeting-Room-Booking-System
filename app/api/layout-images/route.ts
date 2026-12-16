import { NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getTableLayoutImages } from "@/lib/layout-images";

export async function GET() {
  try {
    const db = await getD1Database();
    const images = await getTableLayoutImages(db);
    return NextResponse.json(
      { images },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/layout-images error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการโหลดภาพตัวอย่างผังโต๊ะ" },
      { status: 500 }
    );
  }
}
