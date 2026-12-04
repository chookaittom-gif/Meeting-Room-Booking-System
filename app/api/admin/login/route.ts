import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import { verifyPassword, createSessionToken, passwordFingerprint, roleOf } from "@/lib/auth";
import { clientIdOf, hashClientKey, releaseAttempt, takeAttempt } from "@/lib/rate-limit";

const LOGIN_WINDOW_SEC = 15 * 60;
const MAX_FAILED_LOGINS = 10; // per address and window

// bcrypt hash (cost 12) of a random throwaway string. An unknown username is checked against it, so
// it takes as long as a wrong password and response time does not reveal which usernames exist.
const DUMMY_HASH = "$2a$12$j1rKgjRKbJYgRorG1IPH4uVy7EmNNSVeaSYzSVygdobfyx9sG9Y06";

export async function POST(req: NextRequest) {
  try {
    const { username, password } = ((await req.json().catch(() => null)) ?? {}) as { username?: unknown; password?: unknown };

    if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password || username.length > 100 || password.length > 200) {
      return NextResponse.json({ error: "กรุณาระบุชื่อผู้ใช้และรหัสผ่าน" }, { status: 400 });
    }

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json({ error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" }, { status: 500 });
    }

    // Counted before the password is checked; given back on success
    const attempt = await takeAttempt(db, `login:${await hashClientKey(clientIdOf(req.headers))}`, LOGIN_WINDOW_SEC);
    if (attempt.count > MAX_FAILED_LOGINS) {
      return NextResponse.json(
        { error: "เข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่", code: "RATE_LIMITED" },
        { status: 429, headers: { "Retry-After": String(attempt.retryAfterSec) } }
      );
    }

    let admin: { id: string; username: string; password_hash: string; display_name: string; role?: string } | null = null;
    try {
      admin = await db
        .prepare("SELECT id, username, password_hash, display_name, role FROM admins WHERE username = ?")
        .bind(username.trim().toLowerCase())
        .first<{ id: string; username: string; password_hash: string; display_name: string; role?: string }>();
    } catch {
      // Fallback if role column has not been migrated yet
      admin = await db
        .prepare("SELECT id, username, password_hash, display_name FROM admins WHERE username = ?")
        .bind(username.trim().toLowerCase())
        .first<{ id: string; username: string; password_hash: string; display_name: string }>();
    }

    const isMatch = await verifyPassword(password, admin?.password_hash ?? DUMMY_HASH);
    if (!admin || !isMatch) {
      return NextResponse.json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, { status: 401 });
    }

    await releaseAttempt(db, attempt);
    const adminRole = roleOf(admin.username, admin.role);

    // Create session token (8 hours)
    const token = await createSessionToken({
      adminId: admin.id,
      username: admin.username,
      displayName: admin.display_name,
      role: adminRole,
      pv: await passwordFingerprint(admin.password_hash),
    });

    const response = NextResponse.json({
      success: true,
      admin: {
        id: admin.id,
        username: admin.username,
        displayName: admin.display_name,
        role: adminRole,
      },
    });

    // Set HttpOnly, Secure, SameSite=Lax cookie
    response.cookies.set("admin_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 8 * 60 * 60, // 8 hours
    });

    return response;
  } catch (err: any) {
    console.error("Admin login error:", err);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการเข้าสู่ระบบ" }, { status: 500 });
  }
}
