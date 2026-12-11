import { randomUUIDv7 } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CredentialsService } from '../application/credentials.service.js';
import { AuthFacadeService } from '../application/facade/auth-facade.service.js';
import { LoginService } from '../application/login.service.js';
import type { LoginBackoff } from '../application/ports/login-backoff.port.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from '../application/registration-errors.js';
import { SessionsService } from '../application/sessions.service.js';
import { CryptoSessionTokens } from '../infrastructure/security/crypto-session-tokens.js';
import {
  FakeClock,
  FakeUnitOfWork,
  FakeUserDirectory,
  InMemoryCredentialRepository,
  InMemoryRateLimiter,
  InMemorySessionCache,
  InMemorySessionRepository,
  RecordingSessionSockets,
} from './fakes.js';

const EMAIL = 'anna@example.test';
const PASSWORD = 'correct horse test phrase';
const PEER = '198.51.100.9';
let users: FakeUserDirectory;
let limiter: InMemoryRateLimiter;
let sessions: InMemorySessionRepository;
let cache: InMemorySessionCache;
let clock: FakeClock;
let verify: ReturnType<typeof vi.fn<(encoded: string, candidate: string) => Promise<boolean>>>;
let backoff: { remaining: ReturnType<typeof vi.fn<LoginBackoff['remaining']>>; failed: ReturnType<typeof vi.fn<LoginBackoff['failed']>> };
let service: LoginService;
let facade: AuthFacadeService;
let account: string;
let stored: InMemoryCredentialRepository;
let credentials: CredentialsService;

beforeEach(async () => {
  users = new FakeUserDirectory();
  clock = new FakeClock();
  limiter = new InMemoryRateLimiter(clock);
  sessions = new InMemorySessionRepository();
  cache = new InMemorySessionCache();
  stored = new InMemoryCredentialRepository();
  verify = vi.fn(async (encoded: string, candidate: string) => encoded === candidate);
  credentials = new CredentialsService(stored, {
    hash: (password) => Promise.resolve(password),
    verify,
    needsRehash: () => false,
  }, users);
  const sessionService = new SessionsService(sessions, cache, new CryptoSessionTokens(), users, { next: randomUUIDv7 }, clock, new RecordingSessionSockets());
  backoff = { remaining: vi.fn().mockResolvedValue(0), failed: vi.fn().mockResolvedValue(undefined) };
  service = new LoginService(users, credentials, sessionService, limiter, backoff, new FakeUnitOfWork());
  facade = new AuthFacadeService(sessionService, users);
  account = await users.createAccount({ email: EMAIL, handle: 'anna', displayName: 'Анна' });
  await credentials.setPassword(account, PASSWORD);
});

describe('LoginService', () => {
  it('checks each attempt and records indistinguishable failures for known and unknown addresses', async () => {
    await expect(service.login(EMAIL, 'the wrong test phrase', PEER, {})).resolves.toBeNull();
    await expect(service.login('missing@example.test', PASSWORD, PEER, {})).resolves.toBeNull();
    expect(verify).toHaveBeenCalledTimes(2);
    expect(backoff.failed).toHaveBeenCalledTimes(2);
    expect(sessions.rows.size).toBe(0);
  });

  it('does not verify a password during a cooldown, nor if rate limiting is unavailable', async () => {
    backoff.remaining.mockResolvedValue(4);
    await expect(service.login(EMAIL, PASSWORD, PEER, {})).rejects.toBeInstanceOf(RequestRateLimitedError);
    limiter.failing = true;
    await expect(service.login(EMAIL, PASSWORD, PEER, {})).rejects.toBeInstanceOf(RateLimitUnavailableError);
    expect(verify).not.toHaveBeenCalled();
  });

  it('allows an unverified account to sign out but not to use guarded routes', async () => {
    const login = await service.login(' ANNA@EXAMPLE.TEST ', PASSWORD, PEER, {});
    expect(login?.emailVerified).toBe(false);
    const token = login!.session.token;
    expect(await facade.validate(token)).toBeNull();
    await service.logout(token);
    expect(sessions.rows.get(login!.session.sessionId)?.revokedAt).toEqual(clock.now());
  });

  it('starts a fresh session and accepts a verified account at the guarded boundary', async () => {
    await users.markEmailVerified(account, clock.now());
    const a = (await service.login(EMAIL, PASSWORD, PEER, {}))!;
    const b = (await service.login(EMAIL, PASSWORD, PEER, {}))!;
    expect(a.emailVerified).toBe(true);
    expect(a.session.token).not.toBe(b.session.token);
    expect(await facade.validate(a.session.token)).toEqual({ userId: account, sessionId: a.session.sessionId });
    cache.failing = true;
    await expect(service.logout(a.session.token)).rejects.toThrow();
    expect(sessions.rows.get(a.session.sessionId)?.revokedAt).toBeNull();
    cache.failing = false;
    await service.logout(a.session.token);
    expect(await facade.validate(a.session.token)).toBeNull();
    expect(await facade.validate(b.session.token)).not.toBeNull();
  });

  it('does not turn a password check that a reset made stale into a session (Stage 6.5)', async () => {
    // The reset commits after the old password was checked and before the sign-in takes the credential row.
    stored.onLockVersion = async (userId) => {
      stored.onLockVersion = undefined;
      await credentials.setPassword(userId, 'a brand new test phrase');
    };
    await expect(service.login(EMAIL, PASSWORD, PEER, {})).resolves.toBeNull();
    expect(sessions.rows.size).toBe(0);
    expect(backoff.failed).toHaveBeenCalledTimes(1);
    await expect(service.login(EMAIL, PASSWORD, PEER, {})).resolves.toBeNull();
    await expect(service.login(EMAIL, 'a brand new test phrase', PEER, {})).resolves.not.toBeNull();
    expect(sessions.rows.size).toBe(1);
  });
});
