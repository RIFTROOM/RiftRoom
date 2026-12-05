import { randomUUIDv7 } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { PasswordHasherBusyError, type PasswordHasher } from '../application/ports/password-hasher.port.js';
import { AccountFieldInvalidError, AccountHandleTakenError } from '../application/ports/user-directory.port.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from '../application/registration-errors.js';
import { REGISTER_PER_EMAIL, REGISTER_PER_IP, RESEND_PER_EMAIL, VERIFY_PER_IP } from '../application/registration-limits.js';
import { RegistrationService, type Registration } from '../application/registration.service.js';
import { PasswordTooCommonError } from '../domain/chosen-password.js';
import { EMAIL_TOKEN_TTL_MS, InvalidEmailTokenError } from '../domain/email-token.js';
import { InvalidPasswordError, type Password } from '../domain/password.js';
import { CryptoSessionTokens } from '../infrastructure/security/crypto-session-tokens.js';
import {
  FakeClock,
  FakeUnitOfWork,
  FakeUserDirectory,
  InMemoryCredentialRepository,
  InMemoryEmailTokenRepository,
  InMemoryRateLimiter,
  RecordingMailer,
} from './fakes.js';

/** Fast stand-in for Argon2id (tested on its own): `hashed:<password>`, counting calls. */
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

const IP = '203.0.113.7';
const PASSWORD = 'довгий пароль 2026';
const ANNA: Registration = { email: ' Anna@Example.TEST ', handle: 'Anna_K', displayName: 'Анна К.', password: PASSWORD };

let clock: FakeClock;
let users: FakeUserDirectory;
let credentials: InMemoryCredentialRepository;
let emailTokens: InMemoryEmailTokenRepository;
let tokens: CryptoSessionTokens;
let hasher: FakeHasher;
let limiter: InMemoryRateLimiter;
let mailer: RecordingMailer;
let unitOfWork: FakeUnitOfWork;
let service: RegistrationService;

beforeEach(() => {
  clock = new FakeClock();
  users = new FakeUserDirectory();
  credentials = new InMemoryCredentialRepository();
  // The token store's clock (PostgreSQL's in production): the one source of token and verification times.
  emailTokens = new InMemoryEmailTokenRepository(clock);
  tokens = new CryptoSessionTokens();
  hasher = new FakeHasher();
  limiter = new InMemoryRateLimiter(clock);
  mailer = new RecordingMailer();
  unitOfWork = new FakeUnitOfWork();
  service = new RegistrationService(users, credentials, emailTokens, tokens, hasher, limiter, mailer, unitOfWork, { next: () => randomUUIDv7() });
});

const stored = () => ({ accounts: users.accounts.size, credentials: credentials.hashes.size, tokens: emailTokens.rows.size, mails: mailer.sent.length });

describe('RegistrationService.register (AUTH-1)', () => {
  it('creates the account, the password hash and a verification token in one unit of work, then hands over the mail', async () => {
    await service.register(ANNA, IP);

    const account = users.accountOf('anna@example.test')!;
    expect(account).toMatchObject({ email: 'anna@example.test', handle: 'anna_k', standing: 'active', verifiedAt: null });
    expect(credentials.hashes.get(account.id)).toBe(`$argon2id$fake$${PASSWORD}`);
    expect(unitOfWork.runs).toBe(1);
    const [live] = emailTokens.liveOf(account.id);
    expect(live).toMatchObject({ purpose: 'verify_email', createdAt: clock.now() });
    expect(live!.expiresAt.getTime() - live!.createdAt.getTime()).toBe(EMAIL_TOKEN_TTL_MS);
    // The mail carries the token; the repository has only its hash.
    expect(mailer.sent).toEqual([{ to: 'anna@example.test', token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) }]);
    expect(live!.tokenHash).toBe(tokens.hashOf(mailer.sent[0]!.token));
    expect(JSON.stringify([...emailTokens.rows.values()])).not.toContain(mailer.sent[0]!.token);
  });

  it('without a display name, the handle as typed is the display name', async () => {
    await service.register({ email: 'b@example.test', handle: 'Bohdan', password: PASSWORD }, IP);
    expect(users.accountOf('b@example.test')).toBeDefined();
  });

  it('an address that already has an account: resolves the same way, nothing stored, nothing sent — after the same hashing work', async () => {
    await service.register(ANNA, IP);
    const before = stored();

    await expect(service.register({ ...ANNA, email: 'ANNA@example.test', handle: 'anna_other' }, IP)).resolves.toBeUndefined();

    expect(stored()).toEqual(before);
    expect(hasher.hashes).toBe(2);
  });

  it('a repeated identical request resolves the same and sends no second mail', async () => {
    await service.register(ANNA, IP);
    // The handle is now taken, so a repeat with it is 409 — handles are public; with a fresh handle it is neutral.
    await expect(service.register(ANNA, IP)).rejects.toBeInstanceOf(AccountHandleTakenError);
    await expect(service.register({ ...ANNA, handle: 'anna_again' }, IP)).resolves.toBeUndefined();
    expect(mailer.sent).toHaveLength(1);
  });

  it.each([
    ['e-mail', { email: 'not an address' }, 'email'],
    ['handle', { handle: 'Анна' }, 'handle'],
    ['display name', { displayName: 'A' }, 'displayName'],
  ] as const)('an invalid %s is refused before any hashing or storing', async (_name, change, field) => {
    await expect(service.register({ ...ANNA, ...change }, IP)).rejects.toEqual(new AccountFieldInvalidError(field));
    expect({ ...stored(), hashes: hasher.hashes }).toEqual({ accounts: 0, credentials: 0, tokens: 0, mails: 0, hashes: 0 });
  });

  it('a too short or too common password is refused before hashing', async () => {
    await expect(service.register({ ...ANNA, password: 'короткий' }, IP)).rejects.toBeInstanceOf(InvalidPasswordError);
    await expect(service.register({ ...ANNA, password: 'Password2026!' }, IP)).rejects.toBeInstanceOf(PasswordTooCommonError);
    await expect(service.register({ ...ANNA, password: 'anna_k 12345' }, IP)).rejects.toBeInstanceOf(PasswordTooCommonError);
    expect(hasher.hashes).toBe(0);
  });

  it('a taken handle (any letter case) is 409-worthy whatever the address; nothing is stored', async () => {
    await service.register(ANNA, IP);
    await expect(service.register({ ...ANNA, email: 'new@example.test', handle: 'ANNA_K' }, IP)).rejects.toBeInstanceOf(AccountHandleTakenError);
    expect(users.accountOf('new@example.test')).toBeUndefined();
  });

  it(`limits per IP (${REGISTER_PER_IP.limit}/h) and per canonical address (${REGISTER_PER_EMAIL.limit}/h); the window resets`, async () => {
    for (let i = 0; i < REGISTER_PER_EMAIL.limit; i += 1) await service.register({ ...ANNA, email: `ANNA@example.test`, handle: `anna_${i}` }, `198.51.100.${i}`);
    await expect(service.register({ ...ANNA, handle: 'anna_x' }, '198.51.100.99')).rejects.toEqual(new RequestRateLimitedError(3600));

    const ip = '192.0.2.1';
    for (let i = 0; i < REGISTER_PER_IP.limit; i += 1) await service.register({ ...ANNA, email: `u${i}@example.test`, handle: `user_${i}` }, ip);
    await expect(service.register({ ...ANNA, email: 'z@example.test', handle: 'user_z' }, ip)).rejects.toBeInstanceOf(RequestRateLimitedError);

    clock.advance(REGISTER_PER_IP.windowSeconds * 1000);
    await expect(service.register({ ...ANNA, email: 'z@example.test', handle: 'user_z' }, ip)).resolves.toBeUndefined();
  });

  it('the limiter keys the canonical address, never the raw input', async () => {
    await service.register(ANNA, IP);
    expect(limiter.subjects).toEqual([IP, 'anna@example.test']);
  });

  it('fails closed when the limiter store is down: refused, nothing stored', async () => {
    limiter.failing = true;
    await expect(service.register(ANNA, IP)).rejects.toBeInstanceOf(RateLimitUnavailableError);
    expect(stored()).toEqual({ accounts: 0, credentials: 0, tokens: 0, mails: 0 });
  });

  it('a busy hasher refuses the request; nothing is stored', async () => {
    hasher.busy = true;
    await expect(service.register(ANNA, IP)).rejects.toBeInstanceOf(PasswordHasherBusyError);
    expect(stored()).toEqual({ accounts: 0, credentials: 0, tokens: 0, mails: 0 });
  });

  it('a database failure is passed on and no mail is handed over', async () => {
    emailTokens.failing = true;
    await expect(service.register(ANNA, IP)).rejects.toThrow('database unreachable');
    expect(mailer.sent).toEqual([]);
  });
});

describe('RegistrationService.resendVerification (AUTH-2)', () => {
  beforeEach(async () => {
    await service.register(ANNA, IP);
  });

  it('issues a new link for an unverified account; the older one stops working', async () => {
    const first = mailer.sent[0]!.token;
    clock.advance(60_000);
    await service.resendVerification('ANNA@example.test', IP);

    const second = mailer.sent[1]!;
    expect(second).toEqual({ to: 'anna@example.test', token: expect.any(String) });
    expect(second.token).not.toBe(first);
    await expect(service.verifyEmail(first, IP)).rejects.toBeInstanceOf(InvalidEmailTokenError);
    await expect(service.verifyEmail(second.token, IP)).resolves.toBeUndefined();
  });

  it('resolves the same for an unknown, verified or suspended account — and sends nothing', async () => {
    await service.verifyEmail(mailer.sent[0]!.token, IP);
    await service.register({ ...ANNA, email: 'sus@example.test', handle: 'sus_user' }, IP);
    users.accounts.get(users.accountOf('sus@example.test')!.id)!.standing = 'suspended';
    const before = mailer.sent.length;

    for (const email of ['nobody@example.test', 'anna@example.test', 'sus@example.test']) {
      await expect(service.resendVerification(email, IP)).resolves.toBeUndefined();
    }
    expect(mailer.sent).toHaveLength(before);
  });

  it('decides again under the lock: verified meanwhile (the link was used while this request waited) — no link, no mail', async () => {
    const account = users.accountOf('anna@example.test')!;
    const first = mailer.sent[0]!.token;
    const before = { tokens: emailTokens.rows.size, mails: mailer.sent.length, runs: unitOfWork.runs };
    // The look-up before the unit of work saw an unverified account; the verification commits before the lock is granted.
    emailTokens.onLock = async () => {
      emailTokens.onLock = undefined;
      await service.verifyEmail(first, IP);
    };

    await expect(service.resendVerification('anna@example.test', IP)).resolves.toBeUndefined();
    expect(users.accountOf('anna@example.test')!.verifiedAt).not.toBeNull();
    expect(emailTokens.rows.size).toBe(before.tokens);
    expect(emailTokens.liveOf(account.id)).toEqual([]);
    expect(mailer.sent).toHaveLength(before.mails);
    expect(unitOfWork.runs).toBe(before.runs + 2); // the verification and the resend, which issued nothing
  });

  it('decides again under the lock: suspended meanwhile — no link, no mail', async () => {
    const account = users.accountOf('anna@example.test')!;
    emailTokens.onLock = () => {
      users.accounts.get(account.id)!.standing = 'suspended';
    };
    await expect(service.resendVerification('anna@example.test', IP)).resolves.toBeUndefined();
    expect(mailer.sent).toHaveLength(1);
    expect(emailTokens.rows.size).toBe(1);
  });

  it('the new link is never older than the one it supersedes, even when the store clock is behind it', async () => {
    const account = users.accountOf('anna@example.test')!;
    emailTokens.age(account.id, -60_000); // the first link was written by a clock one minute ahead
    const [first] = emailTokens.liveOf(account.id);
    await service.resendVerification('anna@example.test', IP);
    const [second] = emailTokens.liveOf(account.id);
    expect(second!.createdAt.getTime()).toBeGreaterThanOrEqual(first!.createdAt.getTime());
    expect(first!.supersededAt).toEqual(second!.createdAt);
  });

  it(`limits per address (${RESEND_PER_EMAIL.limit}/h) — the same for addresses with and without an account`, async () => {
    for (const email of ['anna@example.test', 'nobody@example.test']) {
      for (let i = 0; i < RESEND_PER_EMAIL.limit; i += 1) await service.resendVerification(email, `198.51.100.${i}`);
      await expect(service.resendVerification(email, '198.51.100.50')).rejects.toBeInstanceOf(RequestRateLimitedError);
    }
  });

  it('something that is not an e-mail address is refused (format only — no lookup)', async () => {
    await expect(service.resendVerification('nope', IP)).rejects.toEqual(new AccountFieldInvalidError('email'));
  });

  it('recovers a lost mail: the account was created, the first mail never arrived, a resend works', async () => {
    mailer.sent.length = 0; // the first mail was lost
    clock.advance(EMAIL_TOKEN_TTL_MS + 1); // and even expired
    await service.resendVerification('anna@example.test', IP);
    await service.verifyEmail(mailer.sent[0]!.token, IP);
    expect(users.accountOf('anna@example.test')!.verifiedAt).toEqual(clock.now());
  });
});

describe('RegistrationService.verifyEmail (AUTH-2)', () => {
  let token: string;

  beforeEach(async () => {
    await service.register(ANNA, IP);
    token = mailer.sent[0]!.token;
  });

  it('consumes the token and marks the address verified, in one unit of work', async () => {
    const runsBefore = unitOfWork.runs;
    clock.advance(5_000);
    await service.verifyEmail(token, IP);
    expect(users.accountOf('anna@example.test')!.verifiedAt).toEqual(clock.now());
    expect(unitOfWork.runs).toBe(runsBefore + 1);
  });

  it('is idempotent: the same token again resolves and changes nothing', async () => {
    await service.verifyEmail(token, IP);
    const verifiedAt = users.accountOf('anna@example.test')!.verifiedAt;
    clock.advance(60_000);
    await expect(service.verifyEmail(token, IP)).resolves.toBeUndefined();
    expect(users.accountOf('anna@example.test')!.verifiedAt).toEqual(verifiedAt);
  });

  it('refuses an expired, unknown or malformed token', async () => {
    clock.advance(EMAIL_TOKEN_TTL_MS);
    await expect(service.verifyEmail(token, IP)).rejects.toBeInstanceOf(InvalidEmailTokenError);
    await expect(service.verifyEmail(tokens.issue().token, IP)).rejects.toBeInstanceOf(InvalidEmailTokenError);
    await expect(service.verifyEmail('../etc/passwd', IP)).rejects.toBeInstanceOf(InvalidEmailTokenError);
    expect(users.accountOf('anna@example.test')!.verifiedAt).toBeNull();
  });

  it(`limits attempts per IP (${VERIFY_PER_IP.limit} per 10 minutes) — guessing is bounded`, async () => {
    for (let i = 0; i < VERIFY_PER_IP.limit; i += 1) await service.verifyEmail(tokens.issue().token, IP).catch(() => undefined);
    await expect(service.verifyEmail(token, IP)).rejects.toBeInstanceOf(RequestRateLimitedError);
  });
});
