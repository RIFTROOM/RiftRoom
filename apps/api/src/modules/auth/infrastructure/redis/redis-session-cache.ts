import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from '../../../../platform/redis/redis.service.js';
import type { CachedSession, SessionCache, SessionCacheLookup } from '../../application/ports/session-cache.port.js';

/** SECURITY §2: `session:{hash}` — the hash of the token, never the token. */
export const sessionCacheKey = (tokenHash: string): string => `session:${tokenHash}`;
/** The value of a revocation mark. */
export const REVOKED_MARK = 'revoked';

interface Entry {
  readonly v: 1;
  /** session id */
  readonly s: string;
  /** user id */
  readonly u: string;
  /** last seen, epoch ms */
  readonly l: number;
  /** absolute expiry, epoch ms */
  readonly e: number;
}

/**
 * SessionCache over Redis (B7: through platform/redis, from infrastructure). Every key gets a TTL (`noeviction`,
 * ARCHITECTURE §9.2). Any Redis failure rejects; SessionsService decides what it means. A value it does not
 * recognise is a miss — the database is asked instead.
 */
@Injectable()
export class RedisSessionCache implements SessionCache {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async get(tokenHash: string): Promise<SessionCacheLookup> {
    const value = await this.redis.client.get(sessionCacheKey(tokenHash));
    if (value === null) return { kind: 'miss' };
    if (value === REVOKED_MARK) return { kind: 'revoked' };
    const session = parse(value);
    return session === null ? { kind: 'miss' } : { kind: 'session', session };
  }

  async fillIfAbsent(tokenHash: string, { sessionId, userId, lastSeenAt, expiresAt }: CachedSession, ttlSeconds: number): Promise<void> {
    const entry: Entry = { v: 1, s: sessionId, u: userId, l: lastSeenAt.getTime(), e: expiresAt.getTime() };
    await this.redis.setWithTtlIfAbsent(sessionCacheKey(tokenHash), JSON.stringify(entry), ttlSeconds);
  }

  async markRevoked(tokenHashes: readonly string[], ttlSeconds: number): Promise<void> {
    await this.redis.setManyWithTtl(
      tokenHashes.map((hash) => [sessionCacheKey(hash), REVOKED_MARK] as const),
      ttlSeconds,
    );
  }
}

function parse(value: string): CachedSession | null {
  try {
    const entry = JSON.parse(value) as Partial<Entry> | null;
    if (
      entry === null ||
      entry.v !== 1 ||
      typeof entry.s !== 'string' ||
      typeof entry.u !== 'string' ||
      !Number.isSafeInteger(entry.l) ||
      !Number.isSafeInteger(entry.e)
    ) {
      return null;
    }
    return { sessionId: entry.s, userId: entry.u, lastSeenAt: new Date(entry.l!), expiresAt: new Date(entry.e!) };
  } catch {
    return null;
  }
}
