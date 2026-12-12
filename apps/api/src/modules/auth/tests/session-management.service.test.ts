import { randomUUIDv7 } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CurrentSessionRevokeError,
  SESSION_LIST_LIMIT,
  SessionManagementService,
  SessionStoreUnavailableError,
} from '../application/session-management.service.js';
import { SessionsService } from '../application/sessions.service.js';
import { SESSION_IDLE_TIMEOUT_MS, SESSION_TOUCH_INTERVAL_MS } from '../domain/session.js';
import { CryptoSessionTokens } from '../infrastructure/security/crypto-session-tokens.js';
import { FakeClock, FakeUserDirectory, InMemorySessionCache, InMemorySessionRepository, RecordingSessionSockets } from './fakes.js';

const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

let clock: FakeClock;
let users: FakeUserDirectory;
let repository: InMemorySessionRepository;
let cache: InMemorySessionCache;
let sessions: SessionsService;
let service: SessionManagementService;

beforeEach(() => {
  clock = new FakeClock();
  users = new FakeUserDirectory();
  repository = new InMemorySessionRepository();
  cache = new InMemorySessionCache();
  sessions = new SessionsService(repository, cache, new CryptoSessionTokens(), users, { next: randomUUIDv7 }, clock, new RecordingSessionSockets());
  service = new SessionManagementService(repository, sessions, clock);
});

async function signedIn(userId: string, userAgent: string | null = MAC_SAFARI) {
  const started = await sessions.start(userId, { ip: '203.0.113.7', userAgent });
  return { ...started, caller: { userId, sessionId: started.sessionId } };
}

describe('SessionManagementService.list', () => {
  it('lists only the caller\'s active sessions: the current one first, then the most recently seen; no IP, UA or token', async () => {
    const userId = users.add();
    const older = await signedIn(userId, null);
    clock.advance(SESSION_TOUCH_INTERVAL_MS);
    const current = await signedIn(userId);
    clock.advance(SESSION_TOUCH_INTERVAL_MS);
    const newest = await signedIn(userId);
    const revoked = await signedIn(userId);
    await sessions.revoke(revoked.sessionId, userId);
    await signedIn(users.add()); // another account

    const list = await service.list(current.caller);
    expect(list.truncated).toBe(false);
    expect(list.sessions.map(({ id, current: isCurrent }) => [id, isCurrent])).toEqual([
      [current.sessionId, true],
      [newest.sessionId, false],
      [older.sessionId, false],
    ]);
    expect(list.sessions[0]).toEqual({
      id: current.sessionId,
      current: true,
      createdAt: expect.any(Date),
      lastSeenAt: expect.any(Date),
      device: { kind: 'desktop', os: 'macOS', browser: 'Safari' },
    });
    expect(list.sessions[2]!.device).toEqual({ kind: 'unknown', os: 'unknown', browser: 'unknown' });
    const text = JSON.stringify(list);
    for (const secret of ['203.0.113.7', 'Mozilla', current.token, newest.token, ...[...repository.rows.values()].map(({ tokenHash }) => tokenHash)]) {
      expect(text).not.toContain(secret);
    }
  });

  it('an idle-expired session is not listed', async () => {
    const userId = users.add();
    const stale = await signedIn(userId);
    clock.advance(SESSION_IDLE_TIMEOUT_MS);
    const current = await signedIn(userId);
    expect((await service.list(current.caller)).sessions.map(({ id }) => id)).toEqual([current.sessionId]);
    expect((await service.list(current.caller)).sessions.map(({ id }) => id)).not.toContain(stale.sessionId);
  });

  it('is bounded: at most SESSION_LIST_LIMIT, the current one always included, `truncated` beyond', async () => {
    const userId = users.add();
    const current = await signedIn(userId);
    for (let i = 0; i < SESSION_LIST_LIMIT + 5; i += 1) {
      clock.advance(1_000);
      await signedIn(userId);
    }
    const list = await service.list(current.caller);
    expect(list.sessions).toHaveLength(SESSION_LIST_LIMIT);
    expect(list.sessions[0]).toMatchObject({ id: current.sessionId, current: true });
    expect(list.truncated).toBe(true);
  });

  it('a store failure is an error, never an empty or partial list', async () => {
    const current = await signedIn(users.add());
    repository.failing = true;
    await expect(service.list(current.caller)).rejects.toBeInstanceOf(SessionStoreUnavailableError);
  });
});

describe('SessionManagementService.revoke and revokeOthers', () => {
  it('ends one other session of the caller; the current one stays valid', async () => {
    const userId = users.add();
    const current = await signedIn(userId);
    const other = await signedIn(userId);
    await expect(service.revoke(current.caller, other.sessionId.toUpperCase())).resolves.toBeUndefined();
    expect(await sessions.validate(other.token)).toBeNull();
    expect(await sessions.validate(current.token)).not.toBeNull();
    expect(cache.entries.get([...repository.rows.values()].find(({ id }) => id === other.sessionId)!.tokenHash)?.value).toBe('revoked');
  });

  it('another account\'s, an unknown and an already ended id: the same answer, nothing changes', async () => {
    const victim = users.add();
    const theirs = await signedIn(victim);
    const caller = await signedIn(users.add());
    const ended = await signedIn(caller.caller.userId);
    await service.revoke(caller.caller, ended.sessionId);

    for (const id of [theirs.sessionId, randomUUIDv7(), ended.sessionId]) {
      await expect(service.revoke(caller.caller, id)).resolves.toBeUndefined();
    }
    expect(await sessions.validate(theirs.token)).toEqual({ userId: victim, sessionId: theirs.sessionId });
    const victimHash = repository.rows.get(theirs.sessionId)!.tokenHash;
    expect(repository.rows.get(theirs.sessionId)!.revokedAt).toBeNull();
    expect(cache.entries.get(victimHash)?.value).not.toBe('revoked');
  });

  it('the current session is refused before any store is touched: it ends through sign-out only', async () => {
    const userId = users.add();
    const current = await signedIn(userId);
    const hash = repository.rows.get(current.sessionId)!.tokenHash;
    for (const id of [current.sessionId, current.sessionId.toUpperCase()]) {
      await expect(service.revoke(current.caller, id)).rejects.toBeInstanceOf(CurrentSessionRevokeError);
    }
    // Even with both stores failing the answer is the same refusal — neither is read nor written.
    cache.failing = true;
    repository.failing = true;
    await expect(service.revoke(current.caller, current.sessionId)).rejects.toBeInstanceOf(CurrentSessionRevokeError);
    cache.failing = false;
    repository.failing = false;
    expect(repository.rows.get(current.sessionId)!.revokedAt).toBeNull();
    expect(cache.entries.get(hash)?.value).not.toBe('revoked');
    expect(await sessions.validate(current.token)).toEqual({ userId, sessionId: current.sessionId });
  });

  it('revokeOthers ends every other session of the caller — never the current one, never another account\'s', async () => {
    const userId = users.add();
    const current = await signedIn(userId);
    const others = [await signedIn(userId), await signedIn(userId)];
    const foreign = await signedIn(users.add());

    expect(await service.revokeOthers(current.caller)).toBe(2);
    for (const other of others) expect(await sessions.validate(other.token)).toBeNull();
    expect(await sessions.validate(current.token)).not.toBeNull();
    expect(await sessions.validate(foreign.token)).not.toBeNull();
    expect(await service.revokeOthers(current.caller)).toBe(0);
  });

  it('Redis down: nothing is revoked and the error is reported; a retry then succeeds', async () => {
    const userId = users.add();
    const current = await signedIn(userId);
    const other = await signedIn(userId);
    cache.failing = true;
    await expect(service.revokeOthers(current.caller)).rejects.toBeInstanceOf(SessionStoreUnavailableError);
    await expect(service.revoke(current.caller, other.sessionId)).rejects.toBeInstanceOf(SessionStoreUnavailableError);
    expect([...repository.rows.values()].every(({ revokedAt }) => revokedAt === null)).toBe(true);
    cache.failing = false;
    expect(await service.revokeOthers(current.caller)).toBe(1);
  });

  it('PostgreSQL fails after the marks: reported as a failure, and the retry completes the database write', async () => {
    const userId = users.add();
    const current = await signedIn(userId);
    const other = await signedIn(userId);
    const write = repository.markRevoked.bind(repository);
    repository.markRevoked = () => Promise.reject(new Error('database unreachable'));
    await expect(service.revoke(current.caller, other.sessionId)).rejects.toBeInstanceOf(SessionStoreUnavailableError);
    expect(repository.rows.get(other.sessionId)!.revokedAt).toBeNull();
    repository.markRevoked = write;
    await service.revoke(current.caller, other.sessionId);
    expect(repository.rows.get(other.sessionId)!.revokedAt).not.toBeNull();
  });
});
