// Test helper: routes check the account in the database, so a test token needs a matching admin row.
import { createSessionToken as sign, passwordFingerprint, AdminSession } from '../lib/auth';
import { getD1Database } from '../lib/db';

export async function createSessionToken(session: Omit<AdminSession, 'exp' | 'pv'>): Promise<string> {
  const db = await getD1Database();
  const role = session.role ?? (session.username === 'chookait' ? 'superadmin' : 'admin');
  const existing = await db
    .prepare('SELECT password_hash FROM admins WHERE id = ?')
    .bind(session.adminId)
    .first<{ password_hash: string }>();
  const hash = existing?.password_hash ?? 'test-hash';
  if (existing) {
    await db.prepare('UPDATE admins SET role = ?, display_name = ? WHERE id = ?').bind(role, session.displayName, session.adminId).run();
  } else {
    const taken = await db.prepare('SELECT id FROM admins WHERE username = ?').bind(session.username).first();
    await db
      .prepare('INSERT INTO admins (id, username, password_hash, display_name, role, created_at) VALUES (?, ?, ?, ?, ?, 1)')
      .bind(session.adminId, taken ? `t_${session.adminId}` : session.username, hash, session.displayName, role)
      .run();
  }
  return sign({ ...session, role, pv: await passwordFingerprint(hash) });
}
