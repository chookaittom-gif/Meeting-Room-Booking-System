import bcrypt from 'bcryptjs';
import { getCloudflareContext } from '@opennextjs/cloudflare';

export interface AdminSession {
  adminId: string;
  username: string;
  displayName: string;
  role?: 'superadmin' | 'admin' | 'staff';
  /** Fingerprint of the password hash at login: a password reset ends the session. */
  pv?: string;
  exp: number;
}

// Used ONLY outside production (vitest / local dev). Production must provide SESSION_SECRET.
const DEV_FALLBACK_SECRET = 'dev-only-session-secret-not-for-production';

/** Session signing secret: explicit arg > Cloudflare env SESSION_SECRET > dev fallback (non-production only). */
async function resolveSecret(explicit?: string): Promise<string> {
  if (explicit) return explicit;
  let fromEnv: string | undefined;
  try {
    const { env } = await getCloudflareContext();
    fromEnv = (env as { SESSION_SECRET?: string }).SESSION_SECRET;
  } catch {
    // no Cloudflare context (tests / next dev)
  }
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV !== 'production') return DEV_FALLBACK_SECRET;
  throw new Error('SESSION_SECRET is not configured'); // fail closed: never sign with a source-embedded key
}

export async function passwordFingerprint(passwordHash: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(passwordHash));
  return Buffer.from(buf).toString('base64url').slice(0, 22);
}

/** The role an account has, from its database row. */
export function roleOf(username: string, role?: string | null): 'superadmin' | 'admin' | 'staff' {
  if (username === 'chookait') return 'superadmin';
  return role === 'superadmin' || role === 'staff' ? role : 'admin';
}

export async function hashPassword(plain: string): Promise<string> {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(plain, salt);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// Simple signed token using Web Crypto API HMAC-SHA256 (pure standard, fast on edge)
async function getCryptoKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function createSessionToken(session: Omit<AdminSession, 'exp'>, secret?: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + 8 * 60 * 60; // 8 hours
  const role = session.role || (session.username === 'chookait' ? 'superadmin' : 'admin');
  const payload: AdminSession = { ...session, role, exp };
  const payloadBase64 = Buffer.from(JSON.stringify(payload)).toString('base64url');

  const key = await getCryptoKey(await resolveSecret(secret));
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadBase64));
  const signatureBase64 = Buffer.from(signatureBuffer).toString('base64url');

  return `${payloadBase64}.${signatureBase64}`;
}

export async function verifySessionToken(token: string, secret?: string): Promise<AdminSession | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [payloadBase64, signatureBase64] = parts;
    const key = await getCryptoKey(await resolveSecret(secret));

    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      Buffer.from(signatureBase64, 'base64url'),
      new TextEncoder().encode(payloadBase64)
    );

    if (!isValid) return null;

    const payload: AdminSession = JSON.parse(Buffer.from(payloadBase64, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);

    if (payload.exp < now) {
      return null; // Expired
    }

    if (!payload.role) {
      payload.role = payload.username === 'chookait' ? 'superadmin' : 'admin';
    }

    return payload;
  } catch {
    return null;
  }
}
