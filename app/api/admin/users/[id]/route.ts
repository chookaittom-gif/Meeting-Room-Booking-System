import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-session";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: targetId } = await params;
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
    }

    const session = await getAdminSession(token);
    if (!session) {
      return NextResponse.json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
    }

    if (session.role !== "superadmin") {
      return NextResponse.json(
        { error: "สิทธิ์การเข้าถึงจำกัดเฉพาะผู้ดูแลระบบสูงสุด (Superadmin) เท่านั้น" },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as any; // bad JSON -> the 400 checks below
    const displayName = body?.display_name === undefined ? undefined : typeof body.display_name === "string" ? body.display_name.trim() : ""; // non-string -> 400 below
    const newRole = body?.role !== undefined ? body.role : undefined;

    if (displayName !== undefined && (displayName.length < 2 || displayName.length > 100)) {
      return NextResponse.json(
        { error: "ชื่อ-นามสกุลต้องมีความยาว 2-100 ตัวอักษร" },
        { status: 400 }
      );
    }

    if (newRole !== undefined && !["admin", "staff"].includes(newRole)) {
      return NextResponse.json(
        { error: "บทบาทไม่ถูกต้อง (ต้องเป็น admin หรือ staff)" },
        { status: 400 }
      );
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const targetAdmin = await db
      .prepare("SELECT id, username, display_name, role FROM admins WHERE id = ?")
      .bind(targetId)
      .first<{ id: string; username: string; display_name: string; role: string }>();

    if (!targetAdmin) {
      return NextResponse.json({ error: "ไม่พบข้อมูลผู้ดูแลระบบที่ต้องการแก้ไข" }, { status: 404 });
    }

    // A superadmin's role is not editable here (stops demote-then-delete around the DELETE guard)
    if (targetAdmin.role === "superadmin" && newRole !== undefined) {
      return NextResponse.json(
        { error: "ไม่สามารถเปลี่ยนสิทธิ์ของบัญชีผู้ดูแลระบบหลักได้" },
        { status: 400 }
      );
    }

    const updatedDisplayName = displayName !== undefined ? displayName : targetAdmin.display_name;
    const updatedRole = newRole !== undefined ? newRole : targetAdmin.role;

    await db
      .prepare("UPDATE admins SET display_name = ?, role = ? WHERE id = ?")
      .bind(updatedDisplayName, updatedRole, targetId)
      .run();

    return NextResponse.json({
      success: true,
      message: newRole && displayName
        ? `อัปเดตข้อมูลผู้ดูแลระบบเป็น "${updatedDisplayName}" (สิทธิ์: ${updatedRole}) เรียบร้อยแล้ว`
        : newRole
        ? `เปลี่ยนสิทธิ์ผู้ใช้เป็น "${updatedRole}" เรียบร้อยแล้ว`
        : `แก้ไขชื่อผู้ดูแลระบบเป็น "${updatedDisplayName}" เรียบร้อยแล้ว`,
      admin: {
        id: targetAdmin.id,
        username: targetAdmin.username,
        displayName: updatedDisplayName,
        role: updatedRole || (targetAdmin.username === "chookait" ? "superadmin" : "admin"),
      },
    });
  } catch (err: any) {
    console.error("PATCH /api/admin/users/[id] error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการแก้ไขข้อมูลผู้ดูแลระบบ" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: targetId } = await params;
    const token = req.cookies.get("admin_session")?.value;
    if (!token) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
    }

    const session = await getAdminSession(token);
    if (!session) {
      return NextResponse.json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, { status: 401 });
    }

    if (session.role !== "superadmin") {
      return NextResponse.json(
        { error: "สิทธิ์การเข้าถึงจำกัดเฉพาะผู้ดูแลระบบสูงสุด (Superadmin) เท่านั้น" },
        { status: 403 }
      );
    }

    // Safety guardrail 1: Cannot delete self
    if (session.adminId === targetId) {
      return NextResponse.json(
        { error: "ไม่สามารถลบบัญชีตนเองได้" },
        { status: 400 }
      );
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    const targetAdmin = await db
      .prepare("SELECT id, username, display_name, role FROM admins WHERE id = ?")
      .bind(targetId)
      .first<{ id: string; username: string; display_name: string; role: string }>();

    if (!targetAdmin) {
      return NextResponse.json({ error: "ไม่พบข้อมูลผู้ดูแลระบบที่ต้องการลบ" }, { status: 404 });
    }

    // Safety guardrail 2: Cannot delete primary superadmin
    if (targetAdmin.username === "chookait" || targetAdmin.role === "superadmin") {
      return NextResponse.json(
        { error: "ไม่สามารถลบบัญชีผู้ดูแลระบบสูงสุด (Superadmin) ได้" },
        { status: 400 }
      );
    }

    await db.prepare("DELETE FROM admins WHERE id = ?").bind(targetId).run();

    return NextResponse.json({
      success: true,
      message: `ลบบัญชีผู้ดูแลระบบ "${targetAdmin.display_name}" (${targetAdmin.username}) เรียบร้อยแล้ว`,
    });
  } catch (err: any) {
    console.error("DELETE /api/admin/users/[id] error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการลบผู้ดูแลระบบ" }, { status: 500 });
  }
}
