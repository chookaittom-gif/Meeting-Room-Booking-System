import { describe, it, expect, afterEach, vi } from 'vitest';
import { createSessionToken, verifySessionToken } from '../lib/auth';

const OLD_HARDCODED_SECRET = 'suan-dusit-lampang-meeting-room-default-secret-key-2026';
const session = { adminId: 'a1', username: 'chookait', displayName: 'ชูเกียรติ', role: 'superadmin' as const };

describe('Phase 16: session signing secret is not source-embedded', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('16.1 token round-trips with the (non-production) fallback secret', async () => {
    const token = await createSessionToken(session);
    expect((await verifySessionToken(token))?.username).toBe('chookait');
  });

  it('16.2 a token forged with the old hardcoded source secret is rejected', async () => {
    const forged = await createSessionToken({ ...session, adminId: 'evil' }, OLD_HARDCODED_SECRET);
    expect(await verifySessionToken(forged)).toBeNull();
  });

  it('16.3 an explicit secret still works for both sign and verify, and a wrong one fails', async () => {
    const token = await createSessionToken(session, 'secret-A');
    expect((await verifySessionToken(token, 'secret-A'))?.adminId).toBe('a1');
    expect(await verifySessionToken(token, 'secret-B')).toBeNull();
  });

  it('16.4 production without SESSION_SECRET fails closed (cannot sign, cannot verify)', async () => {
    const devToken = await createSessionToken(session); // signed with the dev fallback
    vi.stubEnv('NODE_ENV', 'production');
    await expect(createSessionToken(session)).rejects.toThrow('SESSION_SECRET');
    expect(await verifySessionToken(devToken)).toBeNull();
  });
});
