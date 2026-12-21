// Phase 24: admin login / user creation input hardening.
// 1) Non-string username/password -> 400, not a TypeError 500.
// 2) Unknown username still runs bcrypt (same response time as a wrong password).
// 3) Creating a user with a non-string password -> 400.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createSessionToken } from './session';
import { POST as loginPOST } from '../app/api/admin/login/route';
import { POST as usersPOST } from '../app/api/admin/users/route';
import { safeAdminNext } from '../lib/types';

const json = (url: string, body: unknown, cookie?: string) =>
  new NextRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '192.0.2.10', ...(cookie ? { cookie } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const login = (body: unknown) => loginPOST(json('http://localhost:3000/api/admin/login', body));

describe('Phase 24: auth input hardening', () => {
  beforeEach(() => {
    const db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });
  afterEach(() => vi.restoreAllMocks());

  it('24.1 login rejects non-string or malformed credentials with 400', async () => {
    for (const body of [{ username: 123, password: 'x' }, { username: 'a', password: { $ne: 1 } }, { username: 'a' }, '{bad', 'null']) {
      expect((await login(body)).status).toBe(400);
    }
  });

  it('24.2 an unknown username is still checked with bcrypt, then refused with 401', async () => {
    const compare = vi.spyOn(bcrypt, 'compare');
    const res = await login({ username: 'nobody_here', password: 'whatever-123' });
    expect(res.status).toBe(401);
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it('24.3 creating a user with a non-string password or username returns 400', async () => {
    const token = await createSessionToken({ adminId: 'a1', username: 'chookait', displayName: 'แอดมิน', role: 'superadmin' });
    const create = (body: unknown) => usersPOST(json('http://localhost:3000/api/admin/users', body, `admin_session=${token}`));
    expect((await create({ username: 'newuser', displayName: 'ผู้ใช้ใหม่', password: 12345678 })).status).toBe(400);
    expect((await create({ username: 42, displayName: 'ผู้ใช้ใหม่', password: 'longenough1' })).status).toBe(400);
  });

  it('24.4 safeAdminNext allows only /admin and /admin?... and blocks open redirects', () => {
    expect(safeAdminNext('/admin?code=BK-202612-ABCD')).toBe('/admin?code=BK-202612-ABCD');
    expect(safeAdminNext('/admin')).toBe('/admin');
    for (const bad of [
      null,
      undefined,
      '',
      'https://evil.com/admin',
      '//evil.com/admin',
      '/admin/login',
      '/book',
      '/admin?code=1\r\nSet-Cookie:x',
      '/admin\\evil',
    ]) {
      expect(safeAdminNext(bad)).toBe('/admin');
    }
  });
});
