import 'reflect-metadata';
import { randomUUIDv7 } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiErrorSchema, AUTH_ROUTES, RevokeOtherSessionsResponseSchema, SessionListResponseSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApp } from '../../../app.setup.js';
import { loadSessionCookieConfig } from '../../../platform/config/session-cookie-config.js';
import { SESSION_COOKIE_CONFIG } from '../../../platform/http/session/session.guard.js';
import { createApiLogger } from '../../../platform/observability/logger.js';
import { CLOCK } from '../../../shared/clock.js';
import { ID_GENERATOR } from '../../../shared/id-generator.js';
import { SESSION_VALIDATOR, type SessionValidator } from '../../../shared/session-validator.js';
import { AuthFacadeService } from '../application/facade/auth-facade.service.js';
import { SESSION_CACHE } from '../application/ports/session-cache.port.js';
import { SESSION_SOCKETS } from '../application/ports/session-sockets.port.js';
import { SESSION_REPOSITORY } from '../application/ports/session-repository.port.js';
import { SESSION_TOKENS } from '../application/ports/session-tokens.port.js';
import { USER_DIRECTORY } from '../application/ports/user-directory.port.js';
import { SessionManagementService } from '../application/session-management.service.js';
import { SessionsService } from '../application/sessions.service.js';
import { SessionsController } from '../inbound/http/sessions.controller.js';
import { CryptoSessionTokens } from '../infrastructure/security/crypto-session-tokens.js';
import { FakeClock, FakeUserDirectory, InMemorySessionCache, InMemorySessionRepository, RecordingSessionSockets } from './fakes.js';

/*
 * The HTTP contract of session management (Stage 6.6) over the real controller, SessionGuard, SessionValidator
 * (AuthFacadeService: active and verified only), use case, HTTP layer, Origin check and error filter — with in-memory
 * ports (the same flow on PostgreSQL and Redis: test/containers/auth-sessions.int.test.ts).
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
let app: INestApplication;
let url: string;
let users: FakeUserDirectory;
let repository: InMemorySessionRepository;
let cache: InMemorySessionCache;
let sessions: SessionsService;
const logs: string[] = [];

beforeAll(async () => {
  const clock = new FakeClock();
  users = new FakeUserDirectory();
  repository = new InMemorySessionRepository();
  cache = new InMemorySessionCache();
  const moduleRef = await Test.createTestingModule({
    controllers: [SessionsController],
    providers: [
      SessionsService,
      SessionManagementService,
      AuthFacadeService,
      { provide: SESSION_VALIDATOR, inject: [AuthFacadeService], useFactory: (facade: AuthFacadeService): SessionValidator => facade },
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
});

let n = 0;
async function account({ verified = true } = {}): Promise<string> {
  n += 1;
  const id = await users.createAccount({ email: `sessions.${n}@example.test`, handle: `sessions_${n}`, displayName: 'Сесії' });
  if (verified) await users.markEmailVerified(id, new Date());
  return id;
}

async function signIn(userId: string): Promise<{ cookie: string; token: string; sessionId: string }> {
  const { token, sessionId } = await sessions.start(userId, { ip: '203.0.113.9', userAgent: UA });
  return { cookie: `__Host-rr_session=${token}`, token, sessionId };
}

/** Stands in for a revocation step whose store is unreachable. */
const broken = () => Promise.reject(new Error('store unreachable'));

function get(cookie?: string) {
  return fetch(url + AUTH_ROUTES.sessions, { headers: cookie === undefined ? {} : { cookie } });
}

function post(path: string, body: unknown, cookie?: string, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) {
  return fetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers, ...(cookie === undefined ? {} : { cookie }) },
    body: JSON.stringify(body),
  });
}

describe('GET /api/auth/sessions', () => {
  it('200, no-store: only the caller\'s active sessions, the current one first; no IP, User-Agent, token or hash', async () => {
    const userId = await account();
    const other = await signIn(userId);
    const current = await signIn(userId);
    const foreign = await signIn(await account());

    const answer = await get(current.cookie);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    const text = await answer.text();
    const body = SessionListResponseSchema.parse(JSON.parse(text));
    expect(body.truncated).toBe(false);
    expect(body.sessions.map(({ id, current: isCurrent }) => [id, isCurrent])).toEqual([
      [current.sessionId, true],
      [other.sessionId, false],
    ]);
    expect(body.sessions[0]!.device).toEqual({ kind: 'desktop', os: 'Windows', browser: 'Chrome' });
    for (const secret of ['203.0.113.9', 'Mozilla', current.token, other.token, foreign.sessionId, repository.rows.get(current.sessionId)!.tokenHash]) {
      expect(text).not.toContain(secret);
    }
  });

  it('401 without a cookie, with a revoked one and for an unverified account (whose own sign-out route is unchanged)', async () => {
    expect((await get()).status).toBe(401);
    const unverified = await signIn(await account({ verified: false }));
    const refused = await get(unverified.cookie);
    expect(refused.status).toBe(401);
    expect(await refused.json()).toEqual({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });
    expect((await post(AUTH_ROUTES.revokeOtherSessions, {}, unverified.cookie)).status).toBe(401);
  });

  it('503 when the session store is down — never an empty list', async () => {
    const { cookie } = await signIn(await account());
    repository.failing = true;
    expect((await get(cookie)).status).toBe(503);
  });
});

describe('POST /api/auth/sessions/revoke', () => {
  it('204 for another own session: it stops working, the current one keeps working, no cookie is touched', async () => {
    const userId = await account();
    const current = await signIn(userId);
    const other = await signIn(userId);
    const answer = await post(AUTH_ROUTES.revokeSession, { sessionId: other.sessionId }, current.cookie);
    expect(answer.status).toBe(204);
    expect(answer.headers.get('set-cookie')).toBeNull();
    expect((await get(other.cookie)).status).toBe(401);
    expect((await get(current.cookie)).status).toBe(200);
  });

  it('204, byte for byte the same, for another account\'s, an unknown and an already ended id — and nothing changes', async () => {
    const victim = await signIn(await account());
    const userId = await account();
    const current = await signIn(userId);
    const ended = await signIn(userId);
    await post(AUTH_ROUTES.revokeSession, { sessionId: ended.sessionId }, current.cookie);

    const answers = [];
    for (const sessionId of [victim.sessionId, randomUUIDv7(), ended.sessionId]) answers.push(await post(AUTH_ROUTES.revokeSession, { sessionId }, current.cookie));
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204]);
    expect(new Set(await Promise.all(answers.map((answer) => answer.text()))).size).toBe(1);
    expect((await get(victim.cookie)).status).toBe(200);
  });

  it('the current session\'s id: 400 BAD_REQUEST, nothing changes, no cookie is touched — it ends through logout only', async () => {
    const userId = await account();
    const current = await signIn(userId);
    for (const sessionId of [current.sessionId, current.sessionId.toUpperCase()]) {
      const answer = await post(AUTH_ROUTES.revokeSession, { sessionId }, current.cookie);
      expect(answer.status).toBe(400);
      expect(answer.headers.get('set-cookie')).toBeNull();
      expect(answer.headers.get('cache-control')).toBe('no-store');
      expect(ApiErrorSchema.parse(await answer.json()).error.code).toBe('BAD_REQUEST');
    }
    // The refusal reaches no revocation step: with every one of them failing it is still 400, not 503 (validation by
    // SessionGuard keeps working — it is what proves the caller).
    const steps = { find: repository.findUnrevokedByUser, write: repository.markRevoked, marks: cache.markRevoked };
    Object.assign(repository, { findUnrevokedByUser: broken, markRevoked: broken });
    cache.markRevoked = broken;
    try {
      expect((await post(AUTH_ROUTES.revokeSession, { sessionId: current.sessionId }, current.cookie)).status).toBe(400);
    } finally {
      Object.assign(repository, { findUnrevokedByUser: steps.find, markRevoked: steps.write });
      cache.markRevoked = steps.marks;
    }
    expect(repository.rows.get(current.sessionId)!.revokedAt).toBeNull();
    expect((await get(current.cookie)).status).toBe(200);
  });

  it('a store failure: 503, nothing is reported as done and no cookie is touched; the retry succeeds', async () => {
    const userId = await account();
    const current = await signIn(userId);
    const other = await signIn(userId);
    cache.failing = true;
    const failed = await post(AUTH_ROUTES.revokeSession, { sessionId: other.sessionId }, current.cookie);
    expect(failed.status).toBe(503);
    expect(failed.headers.get('set-cookie')).toBeNull();
    expect(repository.rows.get(other.sessionId)!.revokedAt).toBeNull();
    cache.failing = false;
    const retried = await post(AUTH_ROUTES.revokeSession, { sessionId: other.sessionId }, current.cookie);
    expect(retried.status).toBe(204);
    expect(retried.headers.get('set-cookie')).toBeNull();
    expect((await get(other.cookie)).status).toBe(401);
    expect((await get(current.cookie)).status).toBe(200);
  });

  it('400 for a body outside the contract; 415 for non-JSON; 403 without Origin or Sec-Fetch-Site', async () => {
    const userId = await account();
    const current = await signIn(userId);
    const other = await signIn(userId);
    expect((await post(AUTH_ROUTES.revokeSession, { sessionId: 'not-a-uuid' }, current.cookie)).status).toBe(400);
    expect((await post(AUTH_ROUTES.revokeSession, { sessionId: other.sessionId, userId }, current.cookie)).status).toBe(400);
    const form = await fetch(url + AUTH_ROUTES.revokeSession, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin', cookie: current.cookie },
      body: `sessionId=${other.sessionId}`,
    });
    expect(form.status).toBe(415);
    const crossSite = await post(AUTH_ROUTES.revokeSession, { sessionId: other.sessionId }, current.cookie, { origin: 'https://evil.example' });
    expect(crossSite.status).toBe(403);
    expect((await post(AUTH_ROUTES.revokeSession, { sessionId: other.sessionId }, current.cookie, {})).status).toBe(403);
    expect((await get(other.cookie)).status).toBe(200);
  });
});

describe('POST /api/auth/sessions/revoke-others', () => {
  it('200 {revoked}: every other session of the caller ends, the current one stays, other accounts are untouched; repeat → 0', async () => {
    const userId = await account();
    const current = await signIn(userId);
    const others = [await signIn(userId), await signIn(userId)];
    const foreign = await signIn(await account());

    const answer = await post(AUTH_ROUTES.revokeOtherSessions, {}, current.cookie);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(answer.headers.get('set-cookie')).toBeNull();
    expect(RevokeOtherSessionsResponseSchema.parse(await answer.json())).toEqual({ revoked: 2 });
    for (const other of others) expect((await get(other.cookie)).status).toBe(401);
    expect((await get(current.cookie)).status).toBe(200);
    expect((await get(foreign.cookie)).status).toBe(200);
    expect(await (await post(AUTH_ROUTES.revokeOtherSessions, {}, current.cookie)).json()).toEqual({ revoked: 0 });
  });

  it('Redis down: 503 and nothing revoked; 400 for a non-empty body; 403 cross-site', async () => {
    const userId = await account();
    const current = await signIn(userId);
    const other = await signIn(userId);
    cache.failing = true;
    expect((await post(AUTH_ROUTES.revokeOtherSessions, {}, current.cookie)).status).toBe(503);
    cache.failing = false;
    expect(repository.rows.get(other.sessionId)!.revokedAt).toBeNull();
    expect((await post(AUTH_ROUTES.revokeOtherSessions, { keep: current.sessionId }, current.cookie)).status).toBe(400);
    expect((await post(AUTH_ROUTES.revokeOtherSessions, {}, current.cookie, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await get(other.cookie)).status).toBe(200);
  });

  it('no log line holds a token, an IP address or a User-Agent', () => {
    const all = logs.join('\n');
    expect(all).not.toContain('203.0.113.9');
    expect(all).not.toContain('Mozilla');
    expect(all).not.toMatch(/rr_session=[A-Za-z0-9_-]{43}/);
  });
});
