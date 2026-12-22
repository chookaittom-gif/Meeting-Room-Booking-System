import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";

const PAGE_SIZE = 50;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const bkkDayStart = (d: string) => Math.floor(Date.parse(`${d}T00:00:00+07:00`) / 1000);

export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get("admin_session")?.value;
    const session = token ? await getAdminSession(token) : null;
    if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
    if (session.role !== "admin" && session.role !== "superadmin") {
      return NextResponse.json({ error: "สิทธิ์จำกัดเฉพาะผู้ดูแลระบบ" }, { status: 403 });
    }
    const db = await getD1Database();
    if (!db) return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });

    const q = new URL(req.url).searchParams;
    const where: string[] = [];
    const binds: (string | number)[] = [];
    const code = (q.get("code") ?? "").trim().toUpperCase().slice(0, 30);
    if (code) {
      where.push("instr(booking_code, ?) > 0");
      binds.push(code);
    }
    const from = q.get("from") ?? "";
    const to = q.get("to") ?? "";
    if (DATE_RE.test(from)) {
      where.push("at >= ?");
      binds.push(bkkDayStart(from));
    }
    if (DATE_RE.test(to)) {
      where.push("at < ?");
      binds.push(bkkDayStart(to) + 86400);
    }
    const page = Math.min(10000, Math.max(1, Math.floor(Number(q.get("page")) || 1)));
    // One extra row tells whether there is a next page (no COUNT query).
    const { results } = await db
      .prepare(
        `SELECT id, booking_code, from_status, to_status, actor, detail, at FROM booking_audit
         ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`
      )
      .bind(...binds, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE)
      .all();
    const rows = results ?? [];
    return NextResponse.json({ success: true, rows: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE });
  } catch (err) {
    console.error("GET /api/admin/audit error:", err);
    return NextResponse.json({ error: "โหลดประวัติไม่สำเร็จ" }, { status: 500 });
  }
}
