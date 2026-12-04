// Server-side session check. The signed cookie only says who logged in; whether that account still
// exists, which role it has now and whether its password changed come from the database.
import { AdminSession, passwordFingerprint, roleOf, verifySessionToken } from '@/lib/auth';
import { getD1Database } from '@/lib/db';

export async function getAdminSession(token: string): Promise<AdminSession | null> {
  const session = await verifySessionToken(token);
  if (!session?.pv) return null;

  const db = await getD1Database();
  if (!db) throw new Error('D1 database binding (DB) is not available'); // a clear log line, not a null dereference
  const admin = await db
    .prepare('SELECT username, password_hash, display_name, role FROM admins WHERE id = ?')
    .bind(session.adminId)
    .first<{ username: string; password_hash: string; display_name: string; role: string | null }>();
  if (!admin || (await passwordFingerprint(admin.password_hash)) !== session.pv) return null;

  return { ...session, username: admin.username, displayName: admin.display_name, role: roleOf(admin.username, admin.role) };
}
