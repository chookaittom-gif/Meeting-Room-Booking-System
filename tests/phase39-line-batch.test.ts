import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { createBookingAtomic, updateBookingStatus } from '../lib/booking-service';
import { flushLineQueue, notifyLineApproved } from '../lib/line-service';

describe('Phase 39: LINE approval batching', () => {
  let db: D1Database;
  let pushes: { retryKey: string; messages: any[] }[];
  let status: number;
  const originalEnv = process.env;
  const secrets = { token: 'line-token', groupId: 'group-1' };
  const nowSec = () => Math.floor(Date.now() / 1000);
  const flushAt = (seconds: number) => flushLineQueue(db, secrets, nowSec() + seconds);

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    process.env = { ...originalEnv, LINE_CHANNEL_ACCESS_TOKEN: secrets.token, LINE_GROUP_ID: secrets.groupId };
    pushes = [];
    status = 200;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: any) => {
      pushes.push({ retryKey: init.headers['X-Line-Retry-Key'], messages: JSON.parse(init.body).messages });
      return new Response('{}', { status });
    }));
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Creates an (auto-approved) booking N days from today and runs the approval notice. */
  async function book(key: string, days: number) {
    const day = new Date(Date.now() + 7 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
    const starts = Date.parse(day + 'T09:00:00+07:00') / 1000;
    const { booking } = await createBookingAtomic(db, {
      request_key: key, room_id: 'floor2', activity_name: key, coordinator_name: 'ผู้ประสาน', coordinator_phone: '0812345678',
      meeting_type: 'seminar', attendees_count: 20, staff_count: 1, table_layout: 'theater', vvip_seats: 0, vip_seats: 0,
      items: [], starts_at: starts, ends_at: starts + 7200,
    });
    return { id: booking.id, result: await notifyLineApproved(db, booking.id) };
  }

  const rows = async () =>
    (await db.prepare('SELECT status, attempts FROM line_notifications').all<{ status: string; attempts: number }>()).results;

  it('waits 15 minutes, then sends the queued cards in one push, without cancelled ones', async () => {
    expect((await book('a', 3)).result).toMatchObject({ success: true, queued: true });
    await book('b', 4);
    const c = await book('c', 5);
    await updateBookingStatus(db, c.id, 'approved', 'cancelled', 'admin-1', 'ยกเลิก');

    await flushAt(14 * 60);
    expect(pushes).toHaveLength(0);

    expect(await flushAt(16 * 60)).toEqual({ sent: 2, failed: 0 });
    expect(pushes).toHaveLength(1);
    expect(pushes[0].messages).toHaveLength(2);

    await flushAt(30 * 60);
    expect(pushes).toHaveLength(1);
  });

  it('splits more than 5 cards into several pushes', async () => {
    for (let i = 0; i < 6; i++) await book('n' + i, 3 + i);
    expect(await flushAt(16 * 60)).toEqual({ sent: 6, failed: 0 });
    expect(pushes.map((p) => p.messages.length)).toEqual([5, 1]);
  });

  it('retries a failed batch with the same retry key and stops after 3 attempts', async () => {
    await book('a', 3);
    await book('b', 4);
    status = 500;
    for (const minutes of [16, 17, 22, 28, 34]) await flushAt(minutes * 60);
    expect(pushes).toHaveLength(3); // 17 min is inside the retry delay
    expect(new Set(pushes.map((p) => p.retryKey)).size).toBe(1);
    expect(await rows()).toEqual([{ status: 'failed', attempts: 3 }, { status: 'failed', attempts: 3 }]);
  });

  it('treats 409 (retry key already accepted) as sent', async () => {
    await book('a', 3);
    status = 409;
    expect(await flushAt(16 * 60)).toEqual({ sent: 1, failed: 0 });
  });

  it('never sends rows older than one hour', async () => {
    await book('a', 3);
    await flushAt(61 * 60);
    expect(pushes).toHaveLength(0);
  });

  it('does not send a same-day card twice when the cron runs during its push', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) + 'T06:00:00+07:00'));
    await book('older', 3);
    vi.setSystemTime(Date.now() + 16 * 60_000);
    let fired = false;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: any) => {
      pushes.push({ retryKey: init.headers['X-Line-Retry-Key'], messages: JSON.parse(init.body).messages });
      if (!fired) {
        fired = true;
        await flushAt(0);
      }
      return new Response('{}');
    }));

    await book('URGENT', 0);

    expect(pushes.filter((p) => JSON.stringify(p.messages).includes('URGENT'))).toHaveLength(1);
    expect(await rows()).toEqual([{ status: 'sent', attempts: 1 }, { status: 'sent', attempts: 1 }]);
  });

  it('sends a booking used today at once', async () => {
    // Freeze the clock at 06:00 Bangkok so a 09:00 booking today is still in the future.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) + 'T06:00:00+07:00'));
    const { result } = await book('today', 0);
    expect(result).toEqual({ success: true });
    expect(pushes).toHaveLength(1);
  });
});
