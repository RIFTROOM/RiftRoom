import { createHash, randomBytes, randomUUIDv7 } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { CachedSession, SessionCache } from '../application/ports/session-cache.port.js';

const hash = (): string => createHash('sha256').update(randomBytes(32)).digest('hex');
const entry = (): CachedSession => ({
  sessionId: randomUUIDv7(),
  userId: randomUUIDv7(),
  lastSeenAt: new Date('2026-12-04T10:00:00.000Z'),
  expiresAt: new Date('2027-03-04T10:00:00.000Z'),
});

/** The contract of the SessionCache port: in-memory in unit tests, Redis 8 in the container tests. */
export function describeSessionCacheContract(adapter: string, cache: () => SessionCache): void {
  describe(`SessionCache contract — ${adapter}`, () => {
    it('misses an unknown hash, then returns what was filled in, times included', async () => {
      const key = hash();
      const session = entry();
      expect(await cache().get(key)).toEqual({ kind: 'miss' });
      await cache().fillIfAbsent(key, session, 60);
      expect(await cache().get(key)).toEqual({ kind: 'session', session });
    });

    it('fillIfAbsent never replaces an entry that is there', async () => {
      const key = hash();
      const first = entry();
      await cache().fillIfAbsent(key, first, 60);
      await cache().fillIfAbsent(key, entry(), 60);
      expect(await cache().get(key)).toEqual({ kind: 'session', session: first });
    });

    it('markRevoked replaces entries with revocation marks, and fillIfAbsent cannot bring them back', async () => {
      const [a, b] = [hash(), hash()];
      await cache().fillIfAbsent(a, entry(), 60);
      await cache().markRevoked([a, b], 60);

      expect(await cache().get(a)).toEqual({ kind: 'revoked' });
      expect(await cache().get(b)).toEqual({ kind: 'revoked' });
      await cache().fillIfAbsent(a, entry(), 60);
      expect(await cache().get(a)).toEqual({ kind: 'revoked' });
    });

    it('markRevoked with no hashes does nothing', async () => {
      await expect(cache().markRevoked([], 60)).resolves.toBeUndefined();
    });
  });
}
