import { randomUUIDv7 } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionsService } from '../application/sessions.service.js';
import {
  SESSION_ABSOLUTE_LIFETIME_MS,
  SESSION_CACHE_FILL_DEADLINE_MS,
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_REVOCATION_MARK_TTL_SECONDS,
  SESSION_TOUCH_INTERVAL_MS,
  SessionNotAllowedError,
} from '../domain/session.js';
import { CryptoSessionTokens } from '../infrastructure/security/crypto-session-tokens.js';
import { FakeClock, FakeUserDirectory, InMemorySessionCache, InMemorySessionRepository, RecordingSessionSockets } from './fakes.js';

const DAY = 86_400_000;

let clock: FakeClock;
let repository: InMemorySessionRepository;
let cache: InMemorySessionCache;
let users: FakeUserDirectory;
let tokens: CryptoSessionTokens;
let service: SessionsService;
let sockets: RecordingSessionSockets;

beforeEach(() => {
  clock = new FakeClock();
  repository = new InMemorySessionRepository();
  cache = new InMemorySessionCache();
  users = new FakeUserDirectory();
  tokens = new CryptoSessionTokens();
  sockets = new RecordingSessionSockets();
  service = new SessionsService(repository, cache, tokens, users, { next: () => randomUUIDv7() }, clock, sockets);
});

const hashOf = (token: string) => tokens.hashOf(token)!;
const rowOf = (sessionId: string) => repository.rows.get(sessionId)!;

describe('SessionsService.start', () => {
  it('stores only the hash of a new 256-bit token, with 90-day absolute expiry and the origin', async () => {
    const userId = users.add();
    const started = await service.start(userId, { ip: '203.0.113.7', userAgent: ' Firefox/150 ' });

    expect(started.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = rowOf(started.sessionId);
    expect(row).toEqual({
      id: started.sessionId,
      userId,
      tokenHash: hashOf(started.token),
      createdAt: clock.now(),
      lastSeenAt: clock.now(),
      expiresAt: new Date(clock.now().getTime() + SESSION_ABSOLUTE_LIFETIME_MS),
      revokedAt: null,
      ip: '203.0.113.7',
      userAgent: 'Firefox/150',
    });
    expect(started.expiresAt).toEqual(row.expiresAt);
    expect(JSON.stringify([...repository.rows.values()])).not.toContain(started.token);
  });

  it('issues a different token every time (no session fixation)', async () => {
    const userId = users.add();
    const a = await service.start(userId);
    const b = await service.start(userId);
    expect(a.token).not.toBe(b.token);
    expect(a.sessionId).not.toBe(b.sessionId);
  });

  it('refuses an unknown or a suspended user — with the same error, and stores nothing', async () => {
    await expect(service.start(randomUUIDv7())).rejects.toBeInstanceOf(SessionNotAllowedError);
    await expect(service.start(users.add('suspended'))).rejects.toBeInstanceOf(SessionNotAllowedError);
    expect(repository.rows.size).toBe(0);
  });
});

describe('SessionsService.validate', () => {
  it('accepts a live session, then serves it from the cache with a TTL of at most 5 minutes', async () => {
    const userId = users.add();
    const { token, sessionId } = await service.start(userId);

    expect(await service.validate(token)).toEqual({ userId, sessionId });
    expect(cache.entries.get(hashOf(token))).toMatchObject({ ttlSeconds: 300, value: { sessionId, userId } });

    repository.failing = true; // the cache alone answers now
    expect(await service.validate(token)).toEqual({ userId, sessionId });
  });

  it('rejects a malformed, an unknown and an empty token without asking anything', async () => {
    repository.failing = true;
    cache.failing = true;
    expect(await service.validate('')).toBeNull();
    expect(await service.validate('not a token')).toBeNull();
    expect(await service.validate(`${'a'.repeat(43)}=`)).toBeNull();
    repository.failing = false;
    cache.failing = false;
    expect(await service.validate(tokens.issue().token)).toBeNull();
  });

  it('expires 30 days after the last activity — on the database path and on the cache path', async () => {
    const { token } = await service.start(users.add());
    expect(await service.validate(token)).not.toBeNull(); // cached now, with lastSeenAt = start

    clock.advance(SESSION_IDLE_TIMEOUT_MS);
    // The (stale) cache entry still exists — the times in it decide, and they say: expired.
    expect(cache.entries.has(hashOf(token))).toBe(true);
    expect(await service.validate(token)).toBeNull();
    cache.expire(hashOf(token));
    expect(await service.validate(token)).toBeNull();
  });

  it('activity keeps a session alive, but never beyond 90 days', async () => {
    const { token, sessionId } = await service.start(users.add());
    for (let week = 1; week <= 12; week += 1) {
      clock.advance(7 * DAY); // 84 days in all
      cache.expire(hashOf(token)); // a week later the cache entry is long gone
      expect(await service.validate(token)).not.toBeNull();
    }
    expect(rowOf(sessionId).lastSeenAt.getTime()).toBeGreaterThan(rowOf(sessionId).createdAt.getTime() + 80 * DAY);
    clock.advance(SESSION_ABSOLUTE_LIFETIME_MS); // well past 90 days from the start
    cache.expire(hashOf(token));
    expect(await service.validate(token)).toBeNull();
  });

  it('a cached entry of a session past its absolute expiry is not accepted', async () => {
    const { token, sessionId } = await service.start(users.add());
    cache.put(hashOf(token), { sessionId, userId: rowOf(sessionId).userId, lastSeenAt: clock.now(), expiresAt: clock.now() });
    expect(await service.validate(token)).toBeNull();
  });

  it('writes last_seen_at at most every 10 minutes', async () => {
    const { token, sessionId } = await service.start(users.add());
    const started = rowOf(sessionId).lastSeenAt;

    clock.advance(SESSION_TOUCH_INTERVAL_MS - 1);
    cache.expire(hashOf(token));
    await service.validate(token);
    expect(rowOf(sessionId).lastSeenAt).toEqual(started);

    clock.advance(1);
    cache.expire(hashOf(token));
    await service.validate(token);
    expect(rowOf(sessionId).lastSeenAt).toEqual(clock.now());
  });

  it('a session revoked in the database is refused even when the cache misses', async () => {
    const userId = users.add();
    const { token, sessionId } = await service.start(userId);
    await repository.markRevoked(userId, [sessionId], clock.now());
    expect(await service.validate(token)).toBeNull();
  });

  it('cache outage: falls back to the database — the truth — and caches nothing', async () => {
    const userId = users.add();
    const { token, sessionId } = await service.start(userId);
    cache.failing = true;
    expect(await service.validate(token)).toEqual({ userId, sessionId });
    await repository.markRevoked(userId, [sessionId], clock.now());
    expect(await service.validate(token)).toBeNull();
    cache.failing = false;
    expect(cache.entries.size).toBe(0);
  });

  it('database outage on a cache miss: rejects — never accepts a session it could not verify', async () => {
    const { token } = await service.start(users.add());
    repository.failing = true;
    await expect(service.validate(token)).rejects.toThrow();
  });

  it('a validation that took longer than the fill deadline does not cache its read', async () => {
    const { token } = await service.start(users.add());
    const slow = new InMemorySessionRepository();
    const original = repository.findByTokenHash.bind(repository);
    slow.findByTokenHash = async (hash) => {
      const row = await original(hash);
      clock.advance(SESSION_CACHE_FILL_DEADLINE_MS);
      return row;
    };
    const stalled = new SessionsService(slow, cache, tokens, users, { next: () => randomUUIDv7() }, clock, sockets);
    expect(await stalled.validate(token)).not.toBeNull();
    expect(cache.entries.has(hashOf(token))).toBe(false);
  });
});

describe('SessionsService.revoke / revokeUserSessions', () => {
  it('revoke: marks the cache first, then the database; the session is refused from then on', async () => {
    const userId = users.add();
    const { token, sessionId } = await service.start(userId);
    await service.validate(token); // cached

    await service.revoke(sessionId, userId);

    expect(cache.entries.get(hashOf(token))).toEqual({ value: 'revoked', ttlSeconds: SESSION_REVOCATION_MARK_TTL_SECONDS });
    expect(rowOf(sessionId).revokedAt).toEqual(clock.now());
    expect(await service.validate(token)).toBeNull();
    cache.expire(hashOf(token)); // after the mark expires, the database still says revoked
    expect(await service.validate(token)).toBeNull();
  });

  it('revoke is idempotent and only touches the session of that user', async () => {
    const userId = users.add();
    const other = users.add();
    const mine = await service.start(userId);
    const theirs = await service.start(other);

    await service.revoke(theirs.sessionId, userId); // not mine: nothing happens
    expect(await service.validate(theirs.token)).not.toBeNull();

    await service.revoke(mine.sessionId, userId);
    await service.revoke(mine.sessionId, userId);
    expect(await service.validate(mine.token)).toBeNull();
  });

  it('cache outage: revocation fails and revokes nothing — the database and the cache never disagree', async () => {
    const userId = users.add();
    const { token, sessionId } = await service.start(userId);
    await service.validate(token); // cached as valid

    cache.failing = true;
    await expect(service.revoke(sessionId, userId)).rejects.toThrow();
    await expect(service.revokeUserSessions(userId)).rejects.toThrow();
    expect(rowOf(sessionId).revokedAt).toBeNull();

    cache.failing = false;
    await service.revoke(sessionId, userId); // retried once the cache is back
    expect(await service.validate(token)).toBeNull();
  });

  it('a validation that read the session before the revocation cannot put it back into the cache', async () => {
    const userId = users.add();
    const { token, sessionId } = await service.start(userId);
    const original = repository.findByTokenHash.bind(repository);
    let revokeDuringRead: (() => Promise<number>) | undefined = () => service.revoke(sessionId, userId);
    repository.findByTokenHash = async (hash) => {
      const row = await original(hash); // read while still valid …
      const revoke = revokeDuringRead;
      revokeDuringRead = undefined;
      await revoke?.(); // … and revoked before this validation writes the cache
      return row;
    };

    expect(await service.validate(token)).not.toBeNull(); // the in-flight request itself is answered as read
    expect(cache.entries.get(hashOf(token))!.value).toBe('revoked');
    expect(await service.validate(token)).toBeNull();
  });

  it('revokeUserSessions ends all current sessions except the one kept, and reports how many', async () => {
    const userId = users.add();
    const [a, b, keep] = [await service.start(userId), await service.start(userId), await service.start(userId)];
    const other = await service.start(users.add());

    expect(await service.revokeUserSessions(userId, { exceptSessionId: keep.sessionId })).toBe(2);
    expect(await service.validate(a.token)).toBeNull();
    expect(await service.validate(b.token)).toBeNull();
    expect(await service.validate(keep.token)).not.toBeNull();
    expect(await service.validate(other.token)).not.toBeNull();
    expect(await service.revokeUserSessions(userId, { exceptSessionId: keep.sessionId })).toBe(0);
    expect(await service.revokeUserSessions(userId)).toBe(1);
  });
});

describe('SessionsService — open sockets of revoked sessions (Stage 7.5)', () => {
  it('every revocation path disconnects exactly the revoked sessions, after the database write', async () => {
    const userId = users.add();
    const [a, b, keep] = [await service.start(userId), await service.start(userId), await service.start(userId)];
    let revokedWhenDisconnected: (Date | null)[] = [];
    const record = sockets.disconnect.bind(sockets);
    sockets.disconnect = (ids) => {
      revokedWhenDisconnected = ids.map((id) => rowOf(id).revokedAt);
      return record(ids);
    };

    await service.revoke(a.sessionId, userId);
    expect(sockets.disconnected).toEqual([[a.sessionId]]);
    expect(revokedWhenDisconnected).toEqual([clock.now()]);

    await service.revokeToken(b.token);
    expect(sockets.disconnected.at(-1)).toEqual([b.sessionId]);

    const extra = await service.start(userId);
    await service.revokeUserSessions(userId, { exceptSessionId: keep.sessionId });
    expect(sockets.disconnected.at(-1)).toEqual([extra.sessionId]);
    expect(sockets.disconnected.flat()).not.toContain(keep.sessionId);
  });

  it('nothing revoked, nothing disconnected; a failed revocation disconnects nothing', async () => {
    const userId = users.add();
    const { sessionId } = await service.start(userId);
    await service.revoke(sessionId, users.add());
    expect(sockets.disconnected).toEqual([]);
    cache.failing = true;
    await expect(service.revoke(sessionId, userId)).rejects.toThrow();
    expect(sockets.disconnected).toEqual([]);
  });

  it('a realtime failure never fails or undoes the revocation', async () => {
    const userId = users.add();
    const { token, sessionId } = await service.start(userId);
    sockets.failing = true;
    await expect(service.revoke(sessionId, userId)).resolves.toBe(1);
    expect(rowOf(sessionId).revokedAt).toEqual(clock.now());
    expect(await service.validate(token)).toBeNull();
  });
});

describe('SessionsService.revokeToken', () => {
  it('persists revocation on retry even when a cache marker from an earlier attempt exists', async () => {
    const userId = users.add();
    const { token, sessionId } = await service.start(userId);
    const other = await service.start(userId);
    const save = vi.spyOn(repository, 'markRevoked').mockRejectedValueOnce(new Error('temporary write failure'));
    await expect(service.revokeToken(token)).rejects.toThrow();
    expect(await service.validate(token)).toBeNull();
    expect(rowOf(sessionId).revokedAt).toBeNull();
    await service.revokeToken(token);
    expect(rowOf(sessionId).revokedAt).toEqual(clock.now());
    expect(rowOf(other.sessionId).revokedAt).toBeNull();
    expect(save).toHaveBeenCalledTimes(2);
    await service.revokeToken(token);
    expect(save).toHaveBeenCalledTimes(2);
  });
});
