import { randomUUIDv7 } from 'node:crypto';
import type { Clock } from '../../../shared/clock.js';
import type { Session } from '../domain/session.js';
import type { CredentialRepository } from '../application/ports/credential-repository.port.js';
import type { CachedSession, SessionCache, SessionCacheLookup } from '../application/ports/session-cache.port.js';
import type { NewSession, SessionRepository } from '../application/ports/session-repository.port.js';
import type { AccountStanding, UserDirectory } from '../application/ports/user-directory.port.js';

/*
 * Test doubles of the `auth` ports (ARCHITECTURE §8: in-memory adapters, fake clock). Test code only — never
 * bound in auth.module.ts. The in-memory repositories and cache pass the same contract suites as the real
 * adapters (tests/*.contract.ts).
 */

/** A clock that moves only when told to. */
export class FakeClock implements Clock {
  constructor(private current = new Date('2026-12-04T10:00:00.000Z')) {}

  now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export class FakeUserDirectory implements UserDirectory {
  readonly standings = new Map<string, AccountStanding>();

  /** A new user id with the given standing. */
  add(standing: AccountStanding = 'active'): string {
    const id = randomUUIDv7();
    this.standings.set(id, standing);
    return id;
  }

  standingOf(userId: string): Promise<AccountStanding> {
    return Promise.resolve(this.standings.get(userId) ?? 'unknown');
  }
}

export class InMemoryCredentialRepository implements CredentialRepository {
  readonly hashes = new Map<string, string>();

  save(userId: string, passwordHash: string): Promise<void> {
    this.hashes.set(userId, passwordHash);
    return Promise.resolve();
  }

  findHash(userId: string): Promise<string | null> {
    return Promise.resolve(this.hashes.get(userId) ?? null);
  }
}

export class InMemorySessionRepository implements SessionRepository {
  readonly rows = new Map<string, Session>();
  /** Set to make every call reject, like an unreachable database. */
  failing = false;

  add(session: NewSession): Promise<void> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    if ([...this.rows.values()].some(({ tokenHash }) => tokenHash === session.tokenHash)) return Promise.reject(new Error('duplicate token hash'));
    if (this.rows.has(session.id)) return Promise.reject(new Error('duplicate session id'));
    this.rows.set(session.id, { ...session, revokedAt: null });
    return Promise.resolve();
  }

  findByTokenHash(tokenHash: string): Promise<Session | null> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    return Promise.resolve([...this.rows.values()].find((row) => row.tokenHash === tokenHash) ?? null);
  }

  findUnrevokedByUser(userId: string): Promise<Session[]> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    return Promise.resolve(
      [...this.rows.values()]
        .filter((row) => row.userId === userId && row.revokedAt === null)
        .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    );
  }

  touch(id: string, now: Date): Promise<Session | null> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    const row = this.rows.get(id);
    if (row === undefined || row.revokedAt !== null || row.expiresAt.getTime() <= now.getTime()) return Promise.resolve(null);
    const touched = { ...row, lastSeenAt: now };
    this.rows.set(id, touched);
    return Promise.resolve(touched);
  }

  markRevoked(ids: readonly string[], now: Date): Promise<number> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    let count = 0;
    for (const id of ids) {
      const row = this.rows.get(id);
      if (row === undefined || row.revokedAt !== null) continue;
      this.rows.set(id, { ...row, revokedAt: now });
      count += 1;
    }
    return Promise.resolve(count);
  }
}

type Stored = { readonly value: CachedSession | 'revoked'; readonly ttlSeconds: number };

/** In-memory SessionCache. TTLs are recorded, not enforced (tests read them); `failing` simulates an outage. */
export class InMemorySessionCache implements SessionCache {
  readonly entries = new Map<string, Stored>();
  failing = false;

  get(tokenHash: string): Promise<SessionCacheLookup> {
    if (this.failing) return Promise.reject(new Error('cache unreachable'));
    const stored = this.entries.get(tokenHash);
    if (stored === undefined) return Promise.resolve({ kind: 'miss' });
    return Promise.resolve(stored.value === 'revoked' ? { kind: 'revoked' } : { kind: 'session', session: stored.value });
  }

  fillIfAbsent(tokenHash: string, session: CachedSession, ttlSeconds: number): Promise<void> {
    if (this.failing) return Promise.reject(new Error('cache unreachable'));
    if (!this.entries.has(tokenHash)) this.entries.set(tokenHash, { value: session, ttlSeconds });
    return Promise.resolve();
  }

  markRevoked(tokenHashes: readonly string[], ttlSeconds: number): Promise<void> {
    if (this.failing) return Promise.reject(new Error('cache unreachable'));
    for (const hash of tokenHashes) this.entries.set(hash, { value: 'revoked', ttlSeconds });
    return Promise.resolve();
  }

  /** Test set-up only: an entry as a stale or foreign writer could have left it. */
  put(tokenHash: string, session: CachedSession): void {
    this.entries.set(tokenHash, { value: session, ttlSeconds: 300 });
  }

  /** Test set-up only: the entry disappears (its TTL ran out). */
  expire(tokenHash: string): void {
    this.entries.delete(tokenHash);
  }
}
