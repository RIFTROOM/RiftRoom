import { randomUUIDv7 } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { PasswordHasherBusyError, type PasswordHasher } from '../application/ports/password-hasher.port.js';
import { AccountFieldInvalidError } from '../application/ports/user-directory.port.js';
import { InvalidResetTokenError, PasswordResetUnavailableError } from '../application/password-reset-errors.js';
import { FORGOT_PASSWORD_PER_EMAIL, FORGOT_PASSWORD_PER_IP, RESET_PASSWORD_PER_IP } from '../application/password-reset-limits.js';
import { PasswordResetService } from '../application/password-reset.service.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from '../application/registration-errors.js';
import { SessionsService } from '../application/sessions.service.js';
import { PasswordTooCommonError } from '../domain/chosen-password.js';
import { PASSWORD_RESET_TOKEN_TTL_MS } from '../domain/email-token.js';
import { InvalidPasswordError, type Password } from '../domain/password.js';
import { CryptoSessionTokens } from '../infrastructure/security/crypto-session-tokens.js';
import {
  FakeClock,
  FakeUnitOfWork,
  FakeUserDirectory,
  InMemoryCredentialRepository,
  InMemoryEmailTokenRepository,
  InMemoryRateLimiter,
  InMemorySessionCache,
  InMemorySessionRepository,
  RecordingSessionSockets,
  RecordingPasswordResetMailer,
} from './fakes.js';

/** Fast stand-in for Argon2id (tested on its own). */
class FakeHasher implements PasswordHasher {
  hashes = 0;
  busy = false;

  hash(password: Password): Promise<string> {
    if (this.busy) return Promise.reject(new PasswordHasherBusyError());
    this.hashes += 1;
    return Promise.resolve(`$argon2id$fake$${password}`);
  }

  verify(hash: string, password: Password): Promise<boolean> {
    return Promise.resolve(hash === `$argon2id$fake$${password}`);
  }

  needsRehash(): boolean {
    return false;
  }
}

const IP = '203.0.113.21';
const EMAIL = 'reset@example.test';
const OLD_PASSWORD = 'старий довгий пароль 2026';
const NEW_PASSWORD = 'новий довгий пароль 2026';

let clock: FakeClock;
let users: FakeUserDirectory;
let credentials: InMemoryCredentialRepository;
let emailTokens: InMemoryEmailTokenRepository;
let hasher: FakeHasher;
let limiter: InMemoryRateLimiter;
let mailer: RecordingPasswordResetMailer;
let sessionRows: InMemorySessionRepository;
let cache: InMemorySessionCache;
let sessions: SessionsService;
let service: PasswordResetService;
let userId: string;

beforeEach(async () => {
  clock = new FakeClock();
  users = new FakeUserDirectory();
  credentials = new InMemoryCredentialRepository();
  emailTokens = new InMemoryEmailTokenRepository(clock);
  hasher = new FakeHasher();
  limiter = new InMemoryRateLimiter(clock);
  mailer = new RecordingPasswordResetMailer();
  sessionRows = new InMemorySessionRepository();
  cache = new InMemorySessionCache();
  const ids = { next: randomUUIDv7 };
  const tokens = new CryptoSessionTokens();
  sessions = new SessionsService(sessionRows, cache, tokens, users, ids, clock, new RecordingSessionSockets());
  service = new PasswordResetService(users, credentials, emailTokens, tokens, hasher, limiter, mailer, sessions, new FakeUnitOfWork(), ids);
  userId = await users.createAccount({ email: EMAIL, handle: 'reset_user', displayName: 'Скидання' });
  await credentials.save(userId, `$argon2id$fake$${OLD_PASSWORD}`);
});

async function requestedLink(): Promise<string> {
  await service.requestReset(EMAIL, IP);
  return mailer.links.at(-1)!.token;
}

describe('PasswordResetService.requestReset', () => {
  it('issues a reset link for an active account and hands the mail over after the unit of work', async () => {
    const token = await requestedLink();
    expect(mailer.links).toEqual([{ to: EMAIL, token }]);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = [...emailTokens.rows.values()];
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ userId, purpose: 'reset_password' });
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(stored[0]!.expiresAt.getTime() - stored[0]!.createdAt.getTime()).toBe(PASSWORD_RESET_TOKEN_TTL_MS);
  });

  it('resolves the same for an unknown or suspended account — and sends nothing', async () => {
    await expect(service.requestReset('nobody@example.test', IP)).resolves.toBeUndefined();
    users.accounts.get(userId)!.standing = 'suspended';
    await expect(service.requestReset(EMAIL, IP)).resolves.toBeUndefined();
    expect(mailer.links).toEqual([]);
    expect(emailTokens.rows.size).toBe(0);
  });

  it('decides again under the lock: suspended meanwhile — no link, no mail', async () => {
    emailTokens.onLock = () => {
      users.accounts.get(userId)!.standing = 'suspended';
    };
    await service.requestReset(EMAIL, IP);
    expect(mailer.links).toEqual([]);
    expect(emailTokens.rows.size).toBe(0);
  });

  it('a newer link supersedes the older one', async () => {
    const first = await requestedLink();
    const second = await requestedLink();
    await expect(service.resetPassword(first, NEW_PASSWORD, IP)).rejects.toBeInstanceOf(InvalidResetTokenError);
    await expect(service.resetPassword(second, NEW_PASSWORD, IP)).resolves.toBeUndefined();
  });

  it('refuses what is not an e-mail address; enforces its limits and fails closed', async () => {
    await expect(service.requestReset('not an address', IP)).rejects.toBeInstanceOf(AccountFieldInvalidError);
    for (let i = 0; i < FORGOT_PASSWORD_PER_EMAIL.limit; i += 1) await service.requestReset(EMAIL, `198.51.100.${i}`);
    await expect(service.requestReset(EMAIL, '198.51.100.200')).rejects.toBeInstanceOf(RequestRateLimitedError);
    expect(FORGOT_PASSWORD_PER_IP.limit).toBeGreaterThan(FORGOT_PASSWORD_PER_EMAIL.limit);
    limiter.failing = true;
    await expect(service.requestReset('other@example.test', IP)).rejects.toBeInstanceOf(RateLimitUnavailableError);
  });

  it('a store failure is not reported as accepted and sends nothing', async () => {
    emailTokens.failing = true;
    await expect(service.requestReset(EMAIL, IP)).rejects.toBeInstanceOf(PasswordResetUnavailableError);
    expect(mailer.links).toEqual([]);
  });
});

describe('PasswordResetService.resetPassword', () => {
  it('sets the new password, ends every session, signs nobody in, then sends the notice', async () => {
    const a = await sessions.start(userId);
    const b = await sessions.start(userId);
    const token = await requestedLink();

    await service.resetPassword(token, NEW_PASSWORD, IP);

    expect(credentials.hashes.get(userId)).toBe(`$argon2id$fake$${NEW_PASSWORD}`);
    expect(credentials.versions.get(userId)).toBe(2);
    expect([...sessionRows.rows.values()].every(({ revokedAt }) => revokedAt !== null)).toBe(true);
    expect(sessionRows.rows.size).toBe(2);
    expect(await sessions.validate(a.token)).toBeNull();
    expect(await sessions.validate(b.token)).toBeNull();
    expect(mailer.notices).toEqual([{ to: EMAIL }]);
  });

  it('works once: the same link again is invalid and changes nothing', async () => {
    const token = await requestedLink();
    await service.resetPassword(token, NEW_PASSWORD, IP);
    await expect(service.resetPassword(token, 'ще один довгий пароль', IP)).rejects.toBeInstanceOf(InvalidResetTokenError);
    expect(credentials.hashes.get(userId)).toBe(`$argon2id$fake$${NEW_PASSWORD}`);
    expect(mailer.notices).toHaveLength(1);
  });

  it('an expired, unknown, malformed or verification link is invalid — before any hashing', async () => {
    const token = await requestedLink();
    clock.advance(PASSWORD_RESET_TOKEN_TTL_MS);
    await expect(service.resetPassword(token, NEW_PASSWORD, IP)).rejects.toBeInstanceOf(InvalidResetTokenError);
    await expect(service.resetPassword('A'.repeat(43), NEW_PASSWORD, IP)).rejects.toBeInstanceOf(InvalidResetTokenError);
    await expect(service.resetPassword('not a token', NEW_PASSWORD, IP)).rejects.toBeInstanceOf(InvalidResetTokenError);
    const verification = new CryptoSessionTokens().issue();
    await emailTokens.issue({ id: randomUUIDv7(), userId, purpose: 'verify_email', tokenHash: verification.hash });
    await expect(service.resetPassword(verification.token, NEW_PASSWORD, IP)).rejects.toBeInstanceOf(InvalidResetTokenError);
    expect(hasher.hashes).toBe(0);
    expect(credentials.versions.get(userId)).toBe(1);
  });

  it('applies the password policy of registration, including the account address as context', async () => {
    const token = await requestedLink();
    await expect(service.resetPassword(token, 'short', IP)).rejects.toBeInstanceOf(InvalidPasswordError);
    await expect(service.resetPassword(token, 'password123', IP)).rejects.toBeInstanceOf(PasswordTooCommonError);
    await expect(service.resetPassword(token, 'reset@example.test', IP)).rejects.toBeInstanceOf(PasswordTooCommonError);
    await expect(service.resetPassword(token, NEW_PASSWORD, IP)).resolves.toBeUndefined();
  });

  it('a suspended account cannot reset, also when suspended after the link was checked', async () => {
    const token = await requestedLink();
    emailTokens.onLock = () => {
      users.accounts.get(userId)!.standing = 'suspended';
    };
    await expect(service.resetPassword(token, NEW_PASSWORD, IP)).rejects.toBeInstanceOf(InvalidResetTokenError);
    expect(credentials.versions.get(userId)).toBe(1);
    expect(mailer.notices).toEqual([]);
  });

  it('a Redis or PostgreSQL failure is reported as unavailable, never as done, and sends no notice', async () => {
    await sessions.start(userId);
    const token = await requestedLink();
    cache.failing = true;
    await expect(service.resetPassword(token, NEW_PASSWORD, IP)).rejects.toBeInstanceOf(PasswordResetUnavailableError);
    credentials.failing = true;
    await expect(service.resetPassword((await requestedLink()), NEW_PASSWORD, IP)).rejects.toBeInstanceOf(PasswordResetUnavailableError);
    expect(mailer.notices).toEqual([]);
    // The rollback itself (link kept, old password and sessions unchanged) is checked against PostgreSQL and Redis
    // in test/containers/auth-password-reset.int.test.ts — the in-memory adapters have no transactions.
  });

  it('enforces its per-IP limit, fails closed, and refuses when the hasher is at capacity', async () => {
    const token = await requestedLink();
    hasher.busy = true;
    await expect(service.resetPassword(token, NEW_PASSWORD, IP)).rejects.toBeInstanceOf(PasswordHasherBusyError);
    hasher.busy = false;
    for (let i = 1; i < RESET_PASSWORD_PER_IP.limit; i += 1) await service.resetPassword('x', NEW_PASSWORD, IP).catch(() => undefined);
    await expect(service.resetPassword(token, NEW_PASSWORD, IP)).rejects.toBeInstanceOf(RequestRateLimitedError);
    limiter.failing = true;
    await expect(service.resetPassword(token, NEW_PASSWORD, '198.51.100.1')).rejects.toBeInstanceOf(RateLimitUnavailableError);
    expect(credentials.versions.get(userId)).toBe(1);
  });
});
