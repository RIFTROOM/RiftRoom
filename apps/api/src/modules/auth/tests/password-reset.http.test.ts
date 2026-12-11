import 'reflect-metadata';
import { randomUUIDv7 } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AcceptedResponseSchema, ApiErrorSchema, AUTH_ROUTES, PasswordResetResponseSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApp } from '../../../app.setup.js';
import { createApiLogger } from '../../../platform/observability/logger.js';
import { CLOCK } from '../../../shared/clock.js';
import { ID_GENERATOR } from '../../../shared/id-generator.js';
import { UNIT_OF_WORK } from '../../../shared/unit-of-work.js';
import { CREDENTIAL_REPOSITORY } from '../application/ports/credential-repository.port.js';
import { EMAIL_TOKEN_REPOSITORY } from '../application/ports/email-token-repository.port.js';
import { EMAIL_TOKENS } from '../application/ports/email-tokens.port.js';
import { PASSWORD_HASHER, type PasswordHasher } from '../application/ports/password-hasher.port.js';
import { PASSWORD_RESET_MAILER } from '../application/ports/password-reset-mailer.port.js';
import { RATE_LIMITER } from '../application/ports/rate-limiter.port.js';
import { SESSION_CACHE } from '../application/ports/session-cache.port.js';
import { SESSION_SOCKETS } from '../application/ports/session-sockets.port.js';
import { SESSION_REPOSITORY } from '../application/ports/session-repository.port.js';
import { SESSION_TOKENS } from '../application/ports/session-tokens.port.js';
import { USER_DIRECTORY } from '../application/ports/user-directory.port.js';
import { RESET_PASSWORD_PER_IP } from '../application/password-reset-limits.js';
import { PasswordResetService } from '../application/password-reset.service.js';
import { SessionsService } from '../application/sessions.service.js';
import type { Password } from '../domain/password.js';
import { PasswordResetController } from '../inbound/http/password-reset.controller.js';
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
  RecordingPasswordResetMailer,
  RecordingSessionSockets,
} from './fakes.js';

/*
 * The HTTP contract of password reset (Stage 6.5) over the real controller, use case, HTTP layer and error filter,
 * with in-memory ports (the same flow on PostgreSQL, Redis and Mailpit: test/containers/auth-password-reset.int.test.ts).
 */
const NEW_PASSWORD = 'новий довгий пароль 2026';
let app: INestApplication;
let baseUrl: string;
let users: FakeUserDirectory;
let limiter: InMemoryRateLimiter;
let mailer: RecordingPasswordResetMailer;
let credentials: InMemoryCredentialRepository;
const logs: string[] = [];

const hasher: PasswordHasher = {
  hash: (password: Password) => Promise.resolve(`$argon2id$fake$${password}`),
  verify: () => Promise.resolve(false),
  needsRehash: () => false,
};

beforeAll(async () => {
  const clock = new FakeClock();
  users = new FakeUserDirectory();
  limiter = new InMemoryRateLimiter(clock);
  mailer = new RecordingPasswordResetMailer();
  credentials = new InMemoryCredentialRepository();
  const moduleRef = await Test.createTestingModule({
    controllers: [PasswordResetController],
    providers: [
      PasswordResetService,
      SessionsService,
      { provide: USER_DIRECTORY, useValue: users },
      { provide: CREDENTIAL_REPOSITORY, useValue: credentials },
      { provide: EMAIL_TOKEN_REPOSITORY, useValue: new InMemoryEmailTokenRepository(clock) },
      { provide: EMAIL_TOKENS, useValue: new CryptoSessionTokens() },
      { provide: SESSION_TOKENS, useValue: new CryptoSessionTokens() },
      { provide: SESSION_REPOSITORY, useValue: new InMemorySessionRepository() },
      { provide: SESSION_CACHE, useValue: new InMemorySessionCache() },
      { provide: SESSION_SOCKETS, useValue: new RecordingSessionSockets() },
      { provide: PASSWORD_HASHER, useValue: hasher },
      { provide: RATE_LIMITER, useValue: limiter },
      { provide: PASSWORD_RESET_MAILER, useValue: mailer },
      { provide: UNIT_OF_WORK, useValue: new FakeUnitOfWork() },
      { provide: CLOCK, useValue: clock },
      { provide: ID_GENERATOR, useValue: { next: () => randomUUIDv7() } },
    ],
  }).compile();
  const logger = createApiLogger({ write: (line: string) => void logs.push(line) });
  app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger });
  // Test only: each request acts as its own client through X-Forwarded-For. The API itself trusts no proxy.
  (app as NestExpressApplication).set('trust proxy', 'loopback');
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  limiter.failing = false;
});

let counter = 0;
async function post(path: string, body: unknown, { contentType = 'application/json', ip }: { contentType?: string; ip?: string } = {}) {
  counter += 1;
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'content-type': contentType,
      'sec-fetch-site': 'same-origin',
      'x-forwarded-for': ip ?? `10.${Math.floor(counter / 250) % 250}.1.${(counter % 250) + 1}`,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, text, json: text === '' ? undefined : (JSON.parse(text) as unknown) };
}

async function account(n: string): Promise<{ email: string; id: string }> {
  const email = `reset.${n}@example.test`;
  const id = await users.createAccount({ email, handle: `reset_${n}`, displayName: 'Скидання' });
  await credentials.save(id, '$argon2id$fake$старий довгий пароль');
  return { email, id };
}

const error = (code: string, message: string) => ({ error: { code, message } });

describe('POST /api/auth/password/forgot', () => {
  it('202 {status:"accepted"}, no-store — the same for an existing, an unknown and a suspended address', async () => {
    const known = await account('f1');
    const suspended = await account('f2');
    users.accounts.get(suspended.id)!.standing = 'suspended';
    const answers = [
      await post(AUTH_ROUTES.forgotPassword, { email: known.email }),
      await post(AUTH_ROUTES.forgotPassword, { email: 'nobody.f@example.test' }),
      await post(AUTH_ROUTES.forgotPassword, { email: suspended.email }),
    ];
    for (const answer of answers) {
      expect(answer.status).toBe(202);
      expect(AcceptedResponseSchema.parse(answer.json)).toEqual({ status: 'accepted' });
      expect(answer.headers.get('cache-control')).toBe('no-store');
      expect(answer.headers.get('set-cookie')).toBeNull();
    }
    expect(mailer.links.map(({ to }) => to)).toEqual([known.email]);
  });

  it('400 for what is not an e-mail address or not the contract; 415 for a non-JSON body; GET changes nothing', async () => {
    expect((await post(AUTH_ROUTES.forgotPassword, { email: 'not an address' })).json).toEqual(error('INVALID_EMAIL', 'The e-mail address is invalid.'));
    expect((await post(AUTH_ROUTES.forgotPassword, { email: 'a@example.test', redirect: 'https://evil.test' })).status).toBe(400);
    expect((await post(AUTH_ROUTES.forgotPassword, 'email=a@example.test', { contentType: 'application/x-www-form-urlencoded' })).status).toBe(415);
    const get = await fetch(`${baseUrl}${AUTH_ROUTES.forgotPassword}?email=a@example.test`);
    expect(get.status).toBe(404);
    expect(ApiErrorSchema.parse(await get.json()).error.code).toBe('NOT_FOUND');
  });

  it('503 when the limiter store is down (fail closed)', async () => {
    limiter.failing = true;
    const answer = await post(AUTH_ROUTES.forgotPassword, { email: 'any.f@example.test' });
    expect(answer.status).toBe(503);
    expect(answer.json).toEqual(error('SERVICE_UNAVAILABLE', 'The service is temporarily unavailable.'));
  });
});

describe('POST /api/auth/password/reset', () => {
  it('200 {status:"password_reset"}, no cookie; the link works once; no secret in any log line', async () => {
    const { email, id } = await account('r1');
    await post(AUTH_ROUTES.forgotPassword, { email });
    const { token } = mailer.links.at(-1)!;

    const done = await post(AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD });
    expect(done.status).toBe(200);
    expect(PasswordResetResponseSchema.parse(done.json)).toEqual({ status: 'password_reset' });
    expect(done.headers.get('set-cookie')).toBeNull();
    expect(done.headers.get('cache-control')).toBe('no-store');
    expect(credentials.versions.get(id)).toBe(2);
    expect(mailer.notices).toContainEqual({ to: email });

    const again = await post(AUTH_ROUTES.resetPassword, { token, password: 'ще один довгий пароль' });
    expect(again.status).toBe(400);
    expect(again.json).toEqual(error('INVALID_RESET_TOKEN', 'The link is invalid or has expired.'));
    const all = logs.join('\n');
    for (const secret of [token, NEW_PASSWORD, email]) expect(all).not.toContain(secret);
  });

  it('400 for an unknown token, a weak password and a body outside the contract; GET changes nothing', async () => {
    const { email } = await account('r2');
    await post(AUTH_ROUTES.forgotPassword, { email });
    const { token } = mailer.links.at(-1)!;
    expect((await post(AUTH_ROUTES.resetPassword, { token: 'A'.repeat(43), password: NEW_PASSWORD })).json).toEqual(
      error('INVALID_RESET_TOKEN', 'The link is invalid or has expired.'),
    );
    expect((await post(AUTH_ROUTES.resetPassword, { token, password: 'short' })).json).toEqual(
      error('INVALID_PASSWORD', 'The password does not meet the requirements.'),
    );
    expect((await post(AUTH_ROUTES.resetPassword, { token, password: 'qwertyuiop' })).json).toEqual(
      error('PASSWORD_TOO_COMMON', 'The password is too common. Choose another one.'),
    );
    expect((await post(AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD, userId: 'x' })).status).toBe(400);
    expect((await fetch(`${baseUrl}${AUTH_ROUTES.resetPassword}?token=${token}`)).status).toBe(404);
    expect((await post(AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('429 with Retry-After past the per-IP limit; 503 when the limiter store is down', async () => {
    const ip = '192.0.2.77';
    for (let i = 0; i < RESET_PASSWORD_PER_IP.limit; i += 1) await post(AUTH_ROUTES.resetPassword, { token: 'x', password: NEW_PASSWORD }, { ip });
    const limited = await post(AUTH_ROUTES.resetPassword, { token: 'x', password: NEW_PASSWORD }, { ip });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    limiter.failing = true;
    expect((await post(AUTH_ROUTES.resetPassword, { token: 'x', password: NEW_PASSWORD })).status).toBe(503);
  });
});
