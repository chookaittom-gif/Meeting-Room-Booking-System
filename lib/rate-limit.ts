// Fixed-window counters in `status_lookup_attempts` (D1). An attempt is counted BEFORE the work is
// done, in one atomic statement, so parallel requests cannot all slip under the limit; callers
// release it again when the attempt should not count.

export interface Attempt {
  key: string;
  windowStart: number;
  count: number;
  retryAfterSec: number;
}

/** Cloudflare sets cf-connecting-ip; the header chain is for local development. */
export function clientIdOf(headers: Headers): string {
  return headers.get('cf-connecting-ip') || headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

/** Raw IP addresses are never stored. */
export async function hashClientKey(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function takeAttempt(db: D1Database, key: string, windowSec: number): Promise<Attempt> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSec);
  const row = await db
    .prepare(
      `INSERT INTO status_lookup_attempts (key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(key, window_start) DO UPDATE SET count = count + 1
       RETURNING count`
    )
    .bind(key, windowStart)
    .first<{ count: number }>();
  const count = row?.count ?? 1;
  // Housekeeping on the first attempt of a window: drop windows older than a day
  if (count === 1) {
    await db.prepare('DELETE FROM status_lookup_attempts WHERE window_start < ?').bind(windowStart - 86400).run();
  }
  return { key, windowStart, count, retryAfterSec: windowStart + windowSec - now };
}

export async function releaseAttempt(db: D1Database, attempt: Attempt): Promise<void> {
  await db
    .prepare('UPDATE status_lookup_attempts SET count = count - 1 WHERE key = ? AND window_start = ? AND count > 0')
    .bind(attempt.key, attempt.windowStart)
    .run();
}
