import { NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getEffectiveRoomFeeCatalog } from "@/lib/room-fees";

export async function GET() {
  try {
    const db = await getD1Database();
    const catalog = await getEffectiveRoomFeeCatalog(db);
    return NextResponse.json(
      { catalog },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/room-fees error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการโหลดอัตราค่าห้องประชุม" },
      { status: 500 }
    );
  }
}
