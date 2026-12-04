import { createHash, randomBytes, randomUUIDv7 } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { NewSession, SessionRepository } from '../application/ports/session-repository.port.js';

const T0 = new Date('2026-12-04T10:00:00.000Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const DAY = 86_400_000;

export const freshTokenHash = (): string => createHash('sha256').update(randomBytes(32)).digest('hex');

export function newSession(overrides: Partial<NewSession> = {}): NewSession {
  return {
    id: randomUUIDv7(),
    userId: randomUUIDv7(),
    tokenHash: freshTokenHash(),
    createdAt: T0,
    lastSeenAt: T0,
    expiresAt: at(90 * DAY),
    ip: '203.0.113.7',
    userAgent: 'Mozilla/5.0 (Test)',
    ...overrides,
  };
}

/**
 * The contract of the SessionRepository port (L7): in-memory in unit tests, Prisma on PostgreSQL 18.
 * `existingUser` gives the id of an account that exists — on PostgreSQL a session needs one (foreign key).
 */
export function describeSessionRepositoryContract(
  adapter: string,
  repository: () => SessionRepository,
  existingUser: () => Promise<string>,
): void {
  const aSession = async (overrides: Partial<NewSession> = {}): Promise<NewSession> =>
    newSession({ userId: await existingUser(), ...overrides });

  describe(`SessionRepository contract — ${adapter}`, () => {
    it('stores a session and finds it by token hash, unrevoked', async () => {
      const session = await aSession();
      await repository().add(session);
      expect(await repository().findByTokenHash(session.tokenHash)).toEqual({ ...session, revokedAt: null });
      expect(await repository().findByTokenHash(freshTokenHash())).toBeNull();
    });

    it('keeps an IPv6 address and an unknown origin', async () => {
      const v6 = await aSession({ ip: '2001:db8::1' });
      const unknown = await aSession({ ip: null, userAgent: null });
      await repository().add(v6);
      await repository().add(unknown);
      expect((await repository().findByTokenHash(v6.tokenHash))!.ip).toBe('2001:db8::1');
      expect(await repository().findByTokenHash(unknown.tokenHash)).toMatchObject({ ip: null, userAgent: null });
    });

    it('refuses a second session with the same token hash', async () => {
      const first = await aSession();
      await repository().add(first);
      await expect(repository().add(await aSession({ tokenHash: first.tokenHash }))).rejects.toThrow();
    });

    it('lists the unrevoked sessions of one user, oldest first', async () => {
      const userId = await existingUser();
      const older = await aSession({ userId, createdAt: T0, lastSeenAt: T0 });
      const newer = await aSession({ userId, createdAt: at(1_000), lastSeenAt: at(1_000) });
      const revoked = await aSession({ userId });
      for (const session of [newer, older, revoked, await aSession()]) await repository().add(session);
      await repository().markRevoked([revoked.id], at(5_000));

      expect((await repository().findUnrevokedByUser(userId)).map(({ id }) => id)).toEqual([older.id, newer.id]);
      expect(await repository().findUnrevokedByUser('not-a-uuid')).toEqual([]);
    });

    it('touch moves last_seen_at of a live session and returns it', async () => {
      const session = await aSession();
      await repository().add(session);
      const touched = await repository().touch(session.id, at(DAY));
      expect(touched).toEqual({ ...session, lastSeenAt: at(DAY), revokedAt: null });
      expect((await repository().findByTokenHash(session.tokenHash))!.lastSeenAt).toEqual(at(DAY));
    });

    it('touch leaves a revoked or absolutely expired session alone and returns null', async () => {
      const revoked = await aSession();
      const expired = await aSession({ expiresAt: at(DAY) });
      await repository().add(revoked);
      await repository().add(expired);
      await repository().markRevoked([revoked.id], at(1_000));

      expect(await repository().touch(revoked.id, at(2_000))).toBeNull();
      expect(await repository().touch(expired.id, at(DAY))).toBeNull();
      expect((await repository().findByTokenHash(expired.tokenHash))!.lastSeenAt).toEqual(T0);
      expect(await repository().touch(randomUUIDv7(), at(1_000))).toBeNull();
    });

    it('markRevoked revokes once: a second call keeps the first time and counts nothing', async () => {
      const a = await aSession();
      const b = await aSession();
      await repository().add(a);
      await repository().add(b);

      expect(await repository().markRevoked([a.id, b.id, randomUUIDv7(), 'not-a-uuid'], at(1_000))).toBe(2);
      expect(await repository().markRevoked([a.id], at(9_000))).toBe(0);
      expect((await repository().findByTokenHash(a.tokenHash))!.revokedAt).toEqual(at(1_000));
      expect(await repository().markRevoked([], at(9_000))).toBe(0);
    });
  });
}
