import 'reflect-metadata';
import { randomUUIDv7 } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AcceptedResponseSchema, ApiErrorSchema, AUTH_ROUTES, VerifyEmailResponseSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApp } from '../../../app.setup.js';
import { createApiLogger } from '../../../platform/observability/logger.js';
import { CLOCK } from '../../../shared/clock.js';
import { ID_GENERATOR } from '../../../shared/id-generator.js';
import { UNIT_OF_WORK } from '../../../shared/unit-of-work.js';
import { CREDENTIAL_REPOSITORY } from '../application/ports/credential-repository.port.js';
import { EMAIL_TOKEN_REPOSITORY } from '../application/ports/email-token-repository.port.js';
import { EMAIL_TOKENS } from '../application/ports/email-tokens.port.js';
import { PASSWORD_HASHER, PasswordHasherBusyError, type PasswordHasher } from '../application/ports/password-hasher.port.js';
import { RATE_LIMITER } from '../application/ports/rate-limiter.port.js';
import { USER_DIRECTORY } from '../application/ports/user-directory.port.js';
import { VERIFICATION_MAILER } from '../application/ports/verification-mailer.port.js';
import { REGISTER_PER_IP } from '../application/registration-limits.js';
import { RegistrationService } from '../application/registration.service.js';
import type { Password } from '../domain/password.js';
import { RegistrationController } from '../inbound/http/registration.controller.js';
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

/*
 * The HTTP contract of registration and verification (Stage 6.3) over the real controller, use case, HTTP layer and
 * error filter, with in-memory ports (the same flow on PostgreSQL, Redis and Mailpit: test/containers).
 */
const PASSWORD = 'довгий пароль 2026';
let app: INestApplication;
let baseUrl: string;
let users: FakeUserDirectory;
let limiter: InMemoryRateLimiter;
let mailer: RecordingMailer;
let busy = false;
const logs: string[] = [];

const hasher: PasswordHasher = {
  hash: (password: Password) => (busy ? Promise.reject(new PasswordHasherBusyError()) : Promise.resolve(`$argon2id$fake$${password}`)),
  verify: () => Promise.resolve(false),
  needsRehash: () => false,
};

beforeAll(async () => {
  const clock = new FakeClock();
  users = new FakeUserDirectory();
  limiter = new InMemoryRateLimiter(clock);
  mailer = new RecordingMailer();
  const moduleRef = await Test.createTestingModule({
    controllers: [RegistrationController],
    providers: [
      RegistrationService,
      { provide: USER_DIRECTORY, useValue: users },
      { provide: CREDENTIAL_REPOSITORY, useValue: new InMemoryCredentialRepository() },
      { provide: EMAIL_TOKEN_REPOSITORY, useValue: new InMemoryEmailTokenRepository() },
      { provide: EMAIL_TOKENS, useValue: new CryptoSessionTokens() },
      { provide: PASSWORD_HASHER, useValue: hasher },
      { provide: RATE_LIMITER, useValue: limiter },
      { provide: VERIFICATION_MAILER, useValue: mailer },
      { provide: UNIT_OF_WORK, useValue: new FakeUnitOfWork() },
      { provide: CLOCK, useValue: clock },
      { provide: ID_GENERATOR, useValue: { next: () => randomUUIDv7() } },
    ],
  }).compile();
  const logger = createApiLogger({ write: (line: string) => void logs.push(line) });
  app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger });
  // Test only: every request comes from 127.0.0.1, so the client address is taken from X-Forwarded-For here to let
  // each request act as its own client. The API itself trusts no proxy (Stage 14 decides that).
  (app as NestExpressApplication).set('trust proxy', 'loopback');
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  busy = false;
  limiter.failing = false;
});

let counter = 0;
/** A distinct client address per request unless one is given: the IP limits do not interfere between tests. */
async function post(path: string, body: unknown, { contentType = 'application/json', ip }: { contentType?: string; ip?: string } = {}) {
  counter += 1;
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'content-type': contentType,
      'sec-fetch-site': 'same-origin',
      'x-forwarded-for': ip ?? `10.${Math.floor(counter / 250) % 250}.0.${(counter % 250) + 1}`,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, text, json: text === '' ? undefined : (JSON.parse(text) as unknown) };
}

const registration = (n: string) => ({ email: `user.${n}@example.test`, handle: `user_${n}`, password: PASSWORD });

describe('POST /api/auth/register', () => {
  it('202 {status:"accepted"}, no-store, no account data; the same for an address that already has an account', async () => {
    const first = await post(AUTH_ROUTES.register, registration('a1'));
    const again = await post(AUTH_ROUTES.register, { ...registration('a1'), email: 'USER.A1@example.test', handle: 'user_a1_other' });

    for (const answer of [first, again]) {
      expect(answer.status).toBe(202);
      expect(AcceptedResponseSchema.parse(answer.json)).toEqual({ status: 'accepted' });
      expect(answer.headers.get('cache-control')).toBe('no-store');
      expect(answer.headers.get('set-cookie')).toBeNull();
    }
    // Byte for byte the same answer: nothing tells the two apart.
    expect(again.text).toBe(first.text);
    expect(mailer.sent.filter(({ to }) => to === 'user.a1@example.test')).toHaveLength(1);
  });

  it.each([
    ['INVALID_EMAIL', { email: 'nope' }, 400],
    ['INVALID_HANDLE', { handle: 'Анна' }, 400],
    ['INVALID_DISPLAY_NAME', { displayName: 'A' }, 400],
    ['INVALID_PASSWORD', { password: 'короткий' }, 400],
    ['PASSWORD_TOO_COMMON', { password: 'Password2026!' }, 400],
  ])('%s for an invalid field', async (code, change, status) => {
    const answer = await post(AUTH_ROUTES.register, { ...registration(`f${counter}`), ...change });
    expect(answer.status).toBe(status);
    expect(ApiErrorSchema.parse(answer.json).error.code).toBe(code);
  });

  it('409 HANDLE_TAKEN for a taken handle, whatever the e-mail address', async () => {
    await post(AUTH_ROUTES.register, registration('h1'));
    const answer = await post(AUTH_ROUTES.register, { ...registration('h1'), email: 'someone.else@example.test', handle: 'USER_H1' });
    expect(answer.status).toBe(409);
    expect(answer.json).toEqual({ error: { code: 'HANDLE_TAKEN', message: 'The handle is taken.' } });
  });

  it('400 BAD_REQUEST for a wrong shape or an unknown field; 415 for a non-JSON body', async () => {
    expect((await post(AUTH_ROUTES.register, { ...registration('s1'), role: 'admin' })).json).toEqual({
      error: { code: 'BAD_REQUEST', message: 'The request is invalid.' },
    });
    expect((await post(AUTH_ROUTES.register, { email: 'x@example.test' })).status).toBe(400);
    expect((await post(AUTH_ROUTES.register, '{not json')).status).toBe(400);
    const form = await post(AUTH_ROUTES.register, 'email=a%40b.test&handle=abc&password=xxxxxxxxxxxx', { contentType: 'application/x-www-form-urlencoded' });
    expect(form.status).toBe(415);
    expect(ApiErrorSchema.parse(form.json).error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect((await post(AUTH_ROUTES.register, JSON.stringify(registration('s2')), { contentType: 'text/plain' })).status).toBe(415);
  });

  it(`429 RATE_LIMITED with Retry-After after ${REGISTER_PER_IP.limit} registrations from one address`, async () => {
    const ip = '192.0.2.10';
    for (let i = 0; i < REGISTER_PER_IP.limit; i += 1) expect((await post(AUTH_ROUTES.register, registration(`r${i}`), { ip })).status).toBe(202);
    const answer = await post(AUTH_ROUTES.register, registration('r_last'), { ip });
    expect(answer.status).toBe(429);
    expect(ApiErrorSchema.parse(answer.json).error.code).toBe('RATE_LIMITED');
    expect(Number(answer.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('POST /api/auth/email/resend and /verify', () => {
  it('resend answers 202 with the same body for an unknown, an unverified and a verified address', async () => {
    await post(AUTH_ROUTES.register, registration('v1'));
    const unknown = await post(AUTH_ROUTES.resendVerification, { email: 'nobody.v1@example.test' });
    const unverified = await post(AUTH_ROUTES.resendVerification, { email: 'USER.V1@example.test' });
    const token = mailer.sent.filter(({ to }) => to === 'user.v1@example.test').at(-1)!.token;
    expect((await post(AUTH_ROUTES.verifyEmail, { token })).status).toBe(200);
    const verified = await post(AUTH_ROUTES.resendVerification, { email: 'user.v1@example.test' });

    for (const answer of [unknown, unverified, verified]) {
      expect(answer.status).toBe(202);
      expect(answer.text).toBe(unknown.text);
      expect(answer.headers.get('cache-control')).toBe('no-store');
    }
    expect(mailer.sent.filter(({ to }) => to === 'user.v1@example.test')).toHaveLength(2);
    expect((await post(AUTH_ROUTES.resendVerification, { email: 'nope' })).json).toEqual({
      error: { code: 'INVALID_EMAIL', message: 'The e-mail address is invalid.' },
    });
  });

  it('verify: 200 {status:"verified"}, again 200 (idempotent); superseded, unknown or malformed tokens 400', async () => {
    await post(AUTH_ROUTES.register, registration('v2'));
    const first = mailer.sent.at(-1)!.token;
    await post(AUTH_ROUTES.resendVerification, { email: 'user.v2@example.test' });
    const second = mailer.sent.at(-1)!.token;

    const invalid = { error: { code: 'INVALID_VERIFICATION_TOKEN', message: 'The link is invalid or has expired.' } };
    expect((await post(AUTH_ROUTES.verifyEmail, { token: first })).json).toEqual(invalid);
    const ok = await post(AUTH_ROUTES.verifyEmail, { token: second });
    expect(ok.status).toBe(200);
    expect(VerifyEmailResponseSchema.parse(ok.json)).toEqual({ status: 'verified' });
    expect(ok.headers.get('cache-control')).toBe('no-store');
    expect((await post(AUTH_ROUTES.verifyEmail, { token: second })).text).toBe(ok.text);
    expect(users.accountOf('user.v2@example.test')!.verifiedAt).not.toBeNull();
    expect((await post(AUTH_ROUTES.verifyEmail, { token: new CryptoSessionTokens().issue().token })).json).toEqual(invalid);
    expect((await post(AUTH_ROUTES.verifyEmail, { token: 'short' })).json).toEqual(invalid);
    expect((await post(AUTH_ROUTES.verifyEmail, { token: 1 })).status).toBe(400);
  });

  it('opening the link (GET) changes nothing: the API has no GET route for verification', async () => {
    const response = await fetch(`${baseUrl}${AUTH_ROUTES.verifyEmail}?token=${'x'.repeat(43)}`);
    expect(response.status).toBe(404);
  });
});

describe('outages and leaks', () => {
  it('503 SERVICE_UNAVAILABLE when the limiter store is down or the hasher is busy — and no account is created', async () => {
    const unavailable = { error: { code: 'SERVICE_UNAVAILABLE', message: 'The service is temporarily unavailable.' } };
    limiter.failing = true;
    expect((await post(AUTH_ROUTES.resendVerification, { email: 'a@example.test' })).json).toEqual(unavailable);
    expect((await post(AUTH_ROUTES.register, registration('o1'))).json).toEqual(unavailable);
    limiter.failing = false;
    busy = true;
    const answer = await post(AUTH_ROUTES.register, registration('o2'));
    expect(answer.status).toBe(503);
    expect(answer.json).toEqual(unavailable);
    expect(users.accountOf('user.o1@example.test')).toBeUndefined();
    expect(users.accountOf('user.o2@example.test')).toBeUndefined();
  });

  it('no request log or error record contains an e-mail address, password or token', () => {
    const all = logs.join('\n');
    expect(all).not.toContain('example.test');
    expect(all).not.toContain(PASSWORD);
    for (const { token } of mailer.sent) expect(all).not.toContain(token);
  });
});
