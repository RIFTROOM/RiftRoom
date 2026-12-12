import 'reflect-metadata';
import { randomUUIDv7 } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiErrorSchema, AUTH_ROUTES, SessionStateResponseSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApp } from '../../../app.setup.js';
import { loadSessionCookieConfig } from '../../../platform/config/session-cookie-config.js';
import { SESSION_COOKIE_CONFIG } from '../../../platform/http/session/session.guard.js';
import { createApiLogger } from '../../../platform/observability/logger.js';
import { CLOCK } from '../../../shared/clock.js';
import { ID_GENERATOR } from '../../../shared/id-generator.js';
import { SESSION_CACHE } from '../application/ports/session-cache.port.js';
import { SESSION_SOCKETS } from '../application/ports/session-sockets.port.js';
import { SESSION_REPOSITORY } from '../application/ports/session-repository.port.js';
import { SESSION_TOKENS } from '../application/ports/session-tokens.port.js';
import { USER_DIRECTORY } from '../application/ports/user-directory.port.js';
import { SessionStateService } from '../application/session-state.service.js';
import { SessionsService } from '../application/sessions.service.js';
import { SESSION_IDLE_TIMEOUT_MS, SESSION_TOUCH_INTERVAL_MS } from '../domain/session.js';
import { SessionStateController } from '../inbound/http/session-state.controller.js';
import { CryptoSessionTokens } from '../infrastructure/security/crypto-session-tokens.js';
import { FakeClock, FakeUserDirectory, InMemorySessionCache, InMemorySessionRepository, RecordingSessionSockets } from './fakes.js';

/*
 * GET /api/auth/session (Stage 6.7) over the real controller, use case, SessionsService.inspect, HTTP layer and error
 * filter — with in-memory ports (the same route on PostgreSQL and Redis: test/containers/auth-session-state.int.test.ts).
 */
let app: INestApplication;
let url: string;
let clock: FakeClock;
let users: FakeUserDirectory;
let repository: InMemorySessionRepository;
let cache: InMemorySessionCache;
let sessions: SessionsService;
const logs: string[] = [];

beforeAll(async () => {
  clock = new FakeClock();
  users = new FakeUserDirectory();
  repository = new InMemorySessionRepository();
  cache = new InMemorySessionCache();
  const moduleRef = await Test.createTestingModule({
    controllers: [SessionStateController],
    providers: [
      SessionsService,
      SessionStateService,
      { provide: SESSION_COOKIE_CONFIG, useValue: loadSessionCookieConfig({}) },
      { provide: USER_DIRECTORY, useValue: users },
      { provide: SESSION_REPOSITORY, useValue: repository },
      { provide: SESSION_CACHE, useValue: cache },
      { provide: SESSION_SOCKETS, useValue: new RecordingSessionSockets() },
      { provide: SESSION_TOKENS, useValue: new CryptoSessionTokens() },
      { provide: CLOCK, useValue: clock },
      { provide: ID_GENERATOR, useValue: { next: () => randomUUIDv7() } },
    ],
  }).compile();
  const logger = createApiLogger({ write: (line: string) => void logs.push(line) });
  app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger });
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
  sessions = moduleRef.get(SessionsService);
});

afterAll(async () => app.close());

beforeEach(() => {
  repository.failing = false;
  cache.failing = false;
  users.failing = false;
});

let n = 0;
async function account({ verified = true } = {}): Promise<string> {
  n += 1;
  const id = await users.createAccount({ email: `state.${n}@example.test`, handle: `state_${n}`, displayName: 'Стан Сесії' });
  if (verified) await users.markEmailVerified(id, clock.now());
  return id;
}

async function signIn(userId: string): Promise<{ cookie: string; token: string; sessionId: string }> {
  const { token, sessionId } = await sessions.start(userId, { ip: '203.0.113.9', userAgent: 'Mozilla/5.0' });
  return { cookie: `__Host-rr_session=${token}`, token, sessionId };
}

function read(cookie?: string) {
  return fetch(url + AUTH_ROUTES.session, { headers: cookie === undefined ? {} : { cookie } });
}

async function stateOf(cookie?: string) {
  const answer = await read(cookie);
  expect(answer.status).toBe(200);
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(answer.headers.get('set-cookie')).toBeNull();
  return SessionStateResponseSchema.parse(await answer.json());
}

describe('GET /api/auth/session', () => {
  it('a verified account: authenticated with the public profile only — no e-mail, session id, token or expiry', async () => {
    const userId = await account();
    const session = await signIn(userId);
    const answer = await read(session.cookie);
    const text = await answer.text();
    expect(JSON.parse(text)).toEqual({ status: 'authenticated', user: { id: userId, handle: `state_${n}`, displayName: 'Стан Сесії' } });
    for (const secret of ['example.test', session.token, session.sessionId, repository.rows.get(session.sessionId)!.tokenHash, 'expires']) {
      expect(text).not.toContain(secret);
    }
  });

  it('an unverified account: verification_required and nothing about the account', async () => {
    const session = await signIn(await account({ verified: false }));
    expect(await stateOf(session.cookie)).toEqual({ status: 'verification_required' });
  });

  it('anonymous alike for no cookie, a malformed, unknown, revoked or expired session and a suspended account', async () => {
    const revoked = await signIn(await account());
    await sessions.revokeToken(revoked.token);
    const idle = await signIn(await account());
    const suspendedId = await account();
    const suspended = await signIn(suspendedId);
    users.accounts.get(suspendedId)!.standing = 'suspended';
    const cookies = [undefined, '__Host-rr_session=', '__Host-rr_session=%%%', `__Host-rr_session=${'A'.repeat(43)}`, revoked.cookie, suspended.cookie];
    for (const cookie of cookies) expect(await stateOf(cookie)).toEqual({ status: 'anonymous' });
    clock.advance(SESSION_IDLE_TIMEOUT_MS + 1);
    expect(await stateOf(idle.cookie)).toEqual({ status: 'anonymous' });
  });

  it('side-effect free: never touches last_seen_at, never fills the cache, never sets or clears a cookie', async () => {
    const session = await signIn(await account());
    const before = repository.rows.get(session.sessionId)!.lastSeenAt;
    cache.entries.clear();
    clock.advance(SESSION_TOUCH_INTERVAL_MS * 3);
    expect((await stateOf(session.cookie)).status).toBe('authenticated');
    expect(repository.rows.get(session.sessionId)!.lastSeenAt).toEqual(before);
    expect(cache.entries.size).toBe(0);
    // A validation by a guarded route would touch it — the difference is the point.
    await sessions.validate(session.token);
    expect(repository.rows.get(session.sessionId)!.lastSeenAt).not.toEqual(before);
  });

  it('a revocation mark in the cache wins over the database (the same answer as a guarded route)', async () => {
    const session = await signIn(await account());
    await cache.markRevoked([repository.rows.get(session.sessionId)!.tokenHash], 300);
    expect(await stateOf(session.cookie)).toEqual({ status: 'anonymous' });
  });

  it('a cache failure is skipped (the database decides); a database or directory failure is 503 — never anonymous', async () => {
    const session = await signIn(await account());
    cache.failing = true;
    expect((await stateOf(session.cookie)).status).toBe('authenticated');
    for (const fail of [() => (repository.failing = true), () => (users.failing = true)]) {
      cache.failing = false;
      repository.failing = false;
      users.failing = false;
      cache.entries.clear();
      fail();
      const answer = await read(session.cookie);
      expect(answer.status).toBe(503);
      expect(answer.headers.get('set-cookie')).toBeNull();
      expect(ApiErrorSchema.parse(await answer.json()).error.code).toBe('SERVICE_UNAVAILABLE');
    }
  });

  it('GET only; no log line carries a cookie, a token or an address', async () => {
    const session = await signIn(await account());
    expect((await fetch(url + AUTH_ROUTES.session, { method: 'POST', headers: { cookie: session.cookie, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: '{}' })).status).toBe(404);
    const all = logs.join('\n');
    expect(all).not.toContain(session.token);
    expect(all).not.toContain('example.test');
  });
});
