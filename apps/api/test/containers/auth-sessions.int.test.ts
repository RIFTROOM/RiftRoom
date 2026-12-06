import 'reflect-metadata';
import { createHash, randomBytes, randomUUIDv7 } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AUTH_ROUTES, SessionListResponseSchema } from '@riftroom/contracts';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AUTH_MAIL_POLICY } from '../../src/modules/auth/infrastructure/mail/auth-mail-outbox.js';
import { createPrismaClient, type PrismaClient } from '../../src/platform/database/prisma-client.js';
import { DATABASE_ENV } from '../../src/platform/database/prisma.service.js';
import { MAIL_ENV } from '../../src/platform/mail/mail-transport.js';
import { createApiLogger } from '../../src/platform/observability/logger.js';
import { REDIS_ENV } from '../../src/platform/redis/redis.service.js';
import { startMailpit, startPostgres, startRedis, type TestMailpit, type TestPostgres, type TestRedis } from './preset.js';

/*
 * Session management (Stage 6.6, AUTH-6) end to end: the real API (AppModule.forRoot with RIFTROOM_AUTH_HTTP=enabled)
 * on a clean PostgreSQL 18, Redis 8 and Mailpit (only to read the verification links of synthetic accounts).
 *
 * APIs: `api` (everything works); `apiWithoutSessionCache` — its Redis user may only touch rate-limit keys (a Redis ACL):
 * sign-in and validation work (validation falls back to PostgreSQL), writing revocation marks fails.
 */
const PASSWORD = 'довгий пароль сесій 2026';
const ORIGIN = 'http://localhost:5173';
const VERIFY_LINK = new RegExp(`${ORIGIN.replaceAll('.', '\\.')}/verify-email#token=([A-Za-z0-9_-]{43})`);
const UA = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

let database: TestPostgres | undefined;
let redisServer: TestRedis | undefined;
let mailpit: TestMailpit | undefined;
let sql: PrismaClient | undefined;
let redis: Redis | undefined;
const apps: INestApplication[] = [];
let api = '';
let apiWithoutSessionCache = '';
const logs: string[] = [];
const secrets: string[] = [];

async function startApi(redisUrl: string): Promise<string> {
  const logger = createApiLogger({ write: (line: string) => void logs.push(line) });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot({ logger, authHttp: true })] })
    .overrideProvider(DATABASE_ENV)
    .useValue({ DATABASE_URL: database!.url })
    .overrideProvider(REDIS_ENV)
    .useValue({ REDIS_URL: redisUrl })
    .overrideProvider(MAIL_ENV)
    .useValue({ RIFTROOM_SMTP_URL: mailpit!.smtpUrl, RIFTROOM_MAIL_FROM: 'RiftRoom <no-reply@riftroom.test>', RIFTROOM_PUBLIC_WEB_ORIGIN: ORIGIN })
    .overrideProvider(AUTH_MAIL_POLICY)
    .useValue({ retryDelaysMs: [100], maxPending: 50, drainTimeoutMs: 1_000 })
    .compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger });
  // Test only: every request comes from 127.0.0.1; X-Forwarded-For lets each act as its own client (per-IP limits).
  (app as NestExpressApplication).set('trust proxy', 'loopback');
  await app.listen(0, '127.0.0.1');
  apps.push(app);
  const url = await app.getUrl();
  const deadline = Date.now() + 15_000;
  while ((await fetch(`${url}/api/health/ready`)).status !== 200) {
    if (Date.now() > deadline) throw new Error('the API did not become ready within 15 s');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return url;
}

beforeAll(async () => {
  [database, redisServer, mailpit] = await Promise.all([startPostgres(), startRedis(), startMailpit()]);
  sql = createPrismaClient({ connectionString: database.url });
  redis = new Redis(redisServer.url, { lazyConnect: true });
  await redis.connect();
  const secret = randomBytes(24).toString('hex');
  secrets.push(secret);
  await redis.call('ACL', 'SETUSER', 'limits_only', 'on', `>${secret}`, 'resetkeys', '~ratelimit:*', 'resetchannels', '+@all');
  api = await startApi(redisServer.url);
  apiWithoutSessionCache = await startApi(`redis://limits_only:${secret}@${redisServer.host}:${redisServer.port}`);
});

afterAll(async () => {
  try {
    await Promise.allSettled(apps.map((app) => app.close()));
    if (mailpit) await fetch(`${mailpit.apiUrl}/api/v1/messages`, { method: 'DELETE' });
    redis?.disconnect();
    await sql?.$disconnect();
  } finally {
    await Promise.all([database?.stop(), redisServer?.stop(), mailpit?.stop()]);
  }
});

let client = 0;
async function request(base: string, method: 'GET' | 'POST', path: string, options: { body?: unknown; cookie?: string; ua?: string; site?: boolean } = {}) {
  client += 1;
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      'x-forwarded-for': `10.6.${Math.floor(client / 250)}.${(client % 250) + 1}`,
      ...(options.site === false ? {} : { 'sec-fetch-site': 'same-origin' }),
      ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
      ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
      ...(options.ua === undefined ? {} : { 'user-agent': options.ua }),
    },
    ...(method === 'POST' ? { body: JSON.stringify(options.body ?? {}) } : {}),
  });
  return { status: response.status, text: await response.text(), headers: response.headers };
}

const sha256 = (token: string) => createHash('sha256').update(token, 'ascii').digest('hex');

/** A registered account, verified through the real link from Mailpit unless `verified: false`. */
async function account(name: string, { verified = true } = {}): Promise<{ email: string; userId: string }> {
  const email = `${name}@example.test`;
  expect((await request(api, 'POST', AUTH_ROUTES.register, { body: { email, handle: name.replaceAll('.', '_'), password: PASSWORD } })).status).toBe(202);
  if (verified) {
    await expect
      .poll(async () => {
        const { messages } = (await (await fetch(`${mailpit!.apiUrl}/api/v1/messages?limit=500`)).json()) as { messages: { To: { Address: string }[] }[] };
        return messages.filter(({ To }) => To.some(({ Address }) => Address === email)).length;
      }, { timeout: 15_000, interval: 100 })
      .toBe(1);
    const { messages } = (await (await fetch(`${mailpit!.apiUrl}/api/v1/messages?limit=500`)).json()) as { messages: { ID: string; To: { Address: string }[] }[] };
    const id = messages.find(({ To }) => To.some(({ Address }) => Address === email))!.ID;
    const { Text } = (await (await fetch(`${mailpit!.apiUrl}/api/v1/message/${id}`)).json()) as { Text: string };
    const token = VERIFY_LINK.exec(Text)![1]!;
    secrets.push(token);
    expect((await request(api, 'POST', AUTH_ROUTES.verifyEmail, { body: { token } })).status).toBe(200);
  }
  const [row] = await sql!.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM users.users WHERE email = ${email}`;
  return { email, userId: row!.id };
}

/** Signs in with a given User-Agent; the cookie and the session's id (looked up by its token hash). */
async function signIn(email: string, ua: string = UA.mac): Promise<{ cookie: string; token: string; sessionId: string }> {
  const answer = await request(api, 'POST', AUTH_ROUTES.login, { body: { email, password: PASSWORD }, ua });
  expect(answer.status).toBe(200);
  const cookie = answer.headers.get('set-cookie')!.split(';')[0]!;
  const token = cookie.slice('__Host-rr_session='.length);
  secrets.push(token);
  const [row] = await sql!.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM auth.sessions WHERE token_hash = ${sha256(token)}`;
  return { cookie, token, sessionId: row!.id };
}

async function stateOf(token: string): Promise<{ revokedInDb: boolean; mark: string | null }> {
  const [row] = await sql!.$queryRaw<{ revoked: boolean }[]>`SELECT revoked_at IS NOT NULL AS revoked FROM auth.sessions WHERE token_hash = ${sha256(token)}`;
  return { revokedInDb: row!.revoked, mark: await redis!.get(`session:${sha256(token)}`) };
}

const list = (cookie: string, base = api) => request(base, 'GET', AUTH_ROUTES.sessions, { cookie });

/**
 * Runs `action` while a test transaction holds the row lock of the session with `token`, then terminates the API's
 * connection that waits on that lock — the revocation's database write fails after its Redis marks were written.
 */
async function withDroppedWrite<T>(token: string, action: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held!: () => void;
  const holding = new Promise<void>((resolve) => (held = resolve));
  const lock = sql!.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM auth.sessions WHERE token_hash = ${sha256(token)} FOR UPDATE`;
      held();
      await released;
    },
    { timeout: 60_000, maxWait: 5_000 },
  );
  await holding;
  try {
    const pending = action();
    const waiter = async () =>
      (await sql!.$queryRaw<{ pid: number }[]>`SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`).map(({ pid }) => pid);
    await expect.poll(async () => (await waiter()).length, { timeout: 20_000, interval: 20 }).toBe(1);
    const [pid] = await waiter();
    await sql!.$queryRaw`SELECT pg_terminate_backend(${pid}::int)`;
    return await pending;
  } finally {
    release();
    await lock;
  }
}

describe('session list over PostgreSQL and Redis', () => {
  it('only the caller\'s active sessions: current first, devices as fixed values, no IP/UA/token/hash; expired and revoked hidden', async () => {
    const { email, userId } = await account('list.owner');
    const phone = await signIn(email, UA.phone);
    const windows = await signIn(email, UA.windows);
    const idle = await signIn(email, UA.windows);
    const current = await signIn(email, UA.mac);
    const stranger = await account('list.stranger');
    const foreign = await signIn(stranger.email);
    await sql!.$executeRaw`UPDATE auth.sessions SET last_seen_at = now() - interval '31 days', created_at = now() - interval '40 days' WHERE token_hash = ${sha256(idle.token)}`;
    expect((await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: windows.sessionId }, cookie: current.cookie })).status).toBe(204);

    const answer = await list(current.cookie);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    const body = SessionListResponseSchema.parse(JSON.parse(answer.text));
    expect(body).toEqual({
      truncated: false,
      sessions: [
        { id: current.sessionId, current: true, createdAt: expect.any(String), lastSeenAt: expect.any(String), device: { kind: 'desktop', os: 'macOS', browser: 'Safari' } },
        { id: phone.sessionId, current: false, createdAt: expect.any(String), lastSeenAt: expect.any(String), device: { kind: 'mobile', os: 'iOS', browser: 'Safari' } },
      ],
    });
    for (const secret of ['Mozilla', '10.6.', current.token, phone.token, sha256(current.token), foreign.sessionId, userId]) expect(answer.text).not.toContain(secret);
  });

  it('an unverified account: 401 for the list and both revocations, while its sign-out keeps working (204, cleared cookie)', async () => {
    const { email } = await account('list.unverified', { verified: false });
    const session = await signIn(email);
    expect((await list(session.cookie)).status).toBe(401);
    expect((await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: session.sessionId }, cookie: session.cookie })).status).toBe(401);
    expect((await request(api, 'POST', AUTH_ROUTES.revokeOtherSessions, { cookie: session.cookie })).status).toBe(401);
    const logout = await request(api, 'POST', AUTH_ROUTES.logout, { cookie: session.cookie });
    expect(logout.status).toBe(204);
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await stateOf(session.token)).toEqual({ revokedInDb: true, mark: 'revoked' });
  });
});

describe('revocation over PostgreSQL and Redis', () => {
  it('one other session: revoked in PostgreSQL and marked in Redis; its cookie is refused; the current one keeps working', async () => {
    const { email } = await account('revoke.one');
    const current = await signIn(email);
    const other = await signIn(email, UA.phone);
    expect((await list(other.cookie)).status).toBe(200); // fills the cache entry of `other`
    const answer = await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: other.sessionId.toUpperCase() }, cookie: current.cookie });
    expect(answer.status).toBe(204);
    expect(answer.headers.get('set-cookie')).toBeNull();
    expect(await stateOf(other.token)).toEqual({ revokedInDb: true, mark: 'revoked' });
    expect((await list(other.cookie)).status).toBe(401);
    expect((await list(current.cookie)).status).toBe(200);
  });

  it('another account\'s, an unknown and an already ended id: the same 204, and the other account\'s session is untouched', async () => {
    const victim = await account('revoke.victim');
    const theirs = await signIn(victim.email);
    const { email } = await account('revoke.intruder');
    const current = await signIn(email);
    const ended = await signIn(email);
    await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: ended.sessionId }, cookie: current.cookie });

    const answers = [];
    for (const sessionId of [theirs.sessionId, randomUUIDv7(), ended.sessionId]) {
      answers.push(await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId }, cookie: current.cookie }));
    }
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204]);
    expect(new Set(answers.map(({ text }) => text)).size).toBe(1);
    expect(await stateOf(theirs.token)).toEqual({ revokedInDb: false, mark: null });
    expect((await list(theirs.cookie)).status).toBe(200);
  });

  it('the current session\'s id: 400, nothing changes in either store, the cookie stays; it ends through logout (both stores)', async () => {
    const { email } = await account('revoke.current');
    const current = await signIn(email);
    const refused = await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: current.sessionId }, cookie: current.cookie });
    expect(refused.status).toBe(400);
    expect(JSON.parse(refused.text).error.code).toBe('BAD_REQUEST');
    expect(refused.headers.get('set-cookie')).toBeNull();
    // Not revoked in PostgreSQL and no revocation mark in Redis (the key holds only the guard's cached session entry).
    const untouched = await stateOf(current.token);
    expect(untouched.revokedInDb).toBe(false);
    expect(untouched.mark).not.toBe('revoked');
    expect((await list(current.cookie)).status).toBe(200);

    const logout = await request(api, 'POST', AUTH_ROUTES.logout, { cookie: current.cookie });
    expect(logout.status).toBe(204);
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await stateOf(current.token)).toEqual({ revokedInDb: true, mark: 'revoked' });
    expect((await list(current.cookie)).status).toBe(401);
    expect((await request(api, 'POST', AUTH_ROUTES.logout, { cookie: current.cookie })).status).toBe(204);
  });

  it('all others: every other session revoked in both stores, the current one kept; repeat → {revoked: 0}', async () => {
    const { email } = await account('revoke.others');
    const current = await signIn(email);
    const others = [await signIn(email, UA.phone), await signIn(email, UA.windows), await signIn(email)];
    const stranger = await account('revoke.others.stranger');
    const foreign = await signIn(stranger.email);

    const answer = await request(api, 'POST', AUTH_ROUTES.revokeOtherSessions, { cookie: current.cookie });
    expect(answer.status).toBe(200);
    expect(JSON.parse(answer.text)).toEqual({ revoked: 3 });
    expect(answer.headers.get('set-cookie')).toBeNull();
    for (const other of others) {
      expect(await stateOf(other.token)).toEqual({ revokedInDb: true, mark: 'revoked' });
      expect((await list(other.cookie)).status).toBe(401);
    }
    expect((await stateOf(current.token)).revokedInDb).toBe(false);
    expect(SessionListResponseSchema.parse(JSON.parse((await list(current.cookie)).text)).sessions.map(({ id }) => id)).toEqual([current.sessionId]);
    expect((await list(foreign.cookie)).status).toBe(200);
    expect(JSON.parse((await request(api, 'POST', AUTH_ROUTES.revokeOtherSessions, { cookie: current.cookie })).text)).toEqual({ revoked: 0 });
  });

  it('mutations need the Origin check and JSON; GET changes nothing', async () => {
    const { email } = await account('revoke.origin');
    const current = await signIn(email);
    const other = await signIn(email);
    expect((await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: other.sessionId }, cookie: current.cookie, site: false })).status).toBe(403);
    expect((await request(api, 'POST', AUTH_ROUTES.revokeOtherSessions, { cookie: current.cookie, site: false })).status).toBe(403);
    expect((await request(api, 'GET', `${AUTH_ROUTES.revokeOtherSessions}`, { cookie: current.cookie })).status).toBe(404);
    expect(await stateOf(other.token)).toEqual({ revokedInDb: false, mark: null });
  });
});

/** GET /api/auth/session: always 200, no-store, never a Set-Cookie. */
async function state(cookie?: string, base = api) {
  const answer = await request(base, 'GET', AUTH_ROUTES.session, cookie === undefined ? {} : { cookie });
  expect(answer.status).toBe(200);
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(answer.headers.get('set-cookie')).toBeNull();
  return { body: JSON.parse(answer.text) as unknown, text: answer.text };
}

describe('session state for the web app (Stage 6.7, GET /api/auth/session)', () => {

  it('anonymous → verification_required → authenticated (public profile only) → anonymous after logout', async () => {
    expect((await state()).body).toEqual({ status: 'anonymous' });
    const { email, userId } = await account('state.flow', { verified: false });
    const session = await signIn(email);
    expect((await state(session.cookie)).body).toEqual({ status: 'verification_required' });
    await sql!.$executeRaw`UPDATE users.users SET email_verified_at = now() WHERE id = ${userId}::uuid`;
    const authenticated = await state(session.cookie);
    expect(authenticated.body).toEqual({ status: 'authenticated', user: { id: userId, handle: 'state_flow', displayName: 'state_flow' } });
    for (const secret of [email, session.token, session.sessionId, sha256(session.token)]) expect(authenticated.text).not.toContain(secret);
    expect((await request(api, 'POST', AUTH_ROUTES.logout, { cookie: session.cookie })).status).toBe(204);
    expect((await state(session.cookie)).body).toEqual({ status: 'anonymous' });
  });

  it('read-only on PostgreSQL and Redis: last_seen_at is not touched and no cache entry is written', async () => {
    const { email } = await account('state.readonly');
    const session = await signIn(email);
    await redis!.del(`session:${sha256(session.token)}`);
    await sql!.$executeRaw`UPDATE auth.sessions SET last_seen_at = now() - interval '1 hour', created_at = now() - interval '2 hours' WHERE token_hash = ${sha256(session.token)}`;
    const [before] = await sql!.$queryRaw<{ seen: Date }[]>`SELECT last_seen_at AS seen FROM auth.sessions WHERE token_hash = ${sha256(session.token)}`;
    expect((await state(session.cookie)).body).toMatchObject({ status: 'authenticated' });
    const [after] = await sql!.$queryRaw<{ seen: Date }[]>`SELECT last_seen_at AS seen FROM auth.sessions WHERE token_hash = ${sha256(session.token)}`;
    expect(after!.seen).toEqual(before!.seen);
    expect(await redis!.get(`session:${sha256(session.token)}`)).toBeNull();
  });

  it('without the session cache (Redis ACL) the database decides; a revoked session is anonymous', async () => {
    const { email } = await account('state.nocache');
    const session = await signIn(email);
    const viaDb = await request(apiWithoutSessionCache, 'GET', AUTH_ROUTES.session, { cookie: session.cookie });
    expect(viaDb.status).toBe(200);
    expect(JSON.parse(viaDb.text)).toMatchObject({ status: 'authenticated' });
    expect((await request(api, 'POST', AUTH_ROUTES.logout, { cookie: session.cookie })).status).toBe(204);
    expect(JSON.parse((await request(apiWithoutSessionCache, 'GET', AUTH_ROUTES.session, { cookie: session.cookie })).text)).toEqual({ status: 'anonymous' });
  });
});

describe('failures: nothing partial is reported, and a retry completes', () => {
  it('Redis refuses the revocation marks: 503, nothing revoked in either store, the cookie kept; the retry succeeds', async () => {
    const { email } = await account('failure.redis');
    const current = await signIn(email);
    const other = await signIn(email, UA.phone);

    const one = await request(apiWithoutSessionCache, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: other.sessionId }, cookie: current.cookie });
    expect(one.status).toBe(503);
    expect(one.headers.get('set-cookie')).toBeNull();
    expect((await request(apiWithoutSessionCache, 'POST', AUTH_ROUTES.revokeOtherSessions, { cookie: current.cookie })).status).toBe(503);
    for (const session of [current, other]) expect(await stateOf(session.token)).toEqual({ revokedInDb: false, mark: null });
    // Validation and the list still work there: the database is the truth when the cache cannot be used.
    expect((await list(current.cookie, apiWithoutSessionCache)).status).toBe(200);

    expect(JSON.parse((await request(api, 'POST', AUTH_ROUTES.revokeOtherSessions, { cookie: current.cookie })).text)).toEqual({ revoked: 1 });
    expect(await stateOf(other.token)).toEqual({ revokedInDb: true, mark: 'revoked' });
  });

  it('PostgreSQL drops the connection after the marks: 503 (refused meanwhile by its mark); the retry writes revoked_at', async () => {
    const { email } = await account('failure.postgres');
    const current = await signIn(email);
    const other = await signIn(email, UA.windows);

    const failed = await withDroppedWrite(other.token, () =>
      request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: other.sessionId }, cookie: current.cookie }),
    );
    expect(failed.status).toBe(503);
    expect(await stateOf(other.token)).toEqual({ revokedInDb: false, mark: 'revoked' });
    expect((await list(other.cookie)).status).toBe(401);

    expect((await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: other.sessionId }, cookie: current.cookie })).status).toBe(204);
    expect(await stateOf(other.token)).toEqual({ revokedInDb: true, mark: 'revoked' });
    expect((await list(current.cookie)).status).toBe(200);
  });

  it('the current session, PostgreSQL drops after the marks at logout: 503, cookie kept; a logout retry writes revoked_at and clears it', async () => {
    const { email } = await account('failure.postgres.current');
    const current = await signIn(email);

    const failed = await withDroppedWrite(current.token, () => request(api, 'POST', AUTH_ROUTES.logout, { cookie: current.cookie }));
    expect(failed.status).toBe(503);
    expect(failed.headers.get('set-cookie')).toBeNull();
    expect(await stateOf(current.token)).toEqual({ revokedInDb: false, mark: 'revoked' });
    // The verified routes refuse the half-revoked session (its mark) — which is why the current one ends through logout.
    expect((await list(current.cookie)).status).toBe(401);
    expect((await request(api, 'POST', AUTH_ROUTES.revokeSession, { body: { sessionId: current.sessionId }, cookie: current.cookie })).status).toBe(401);

    const retried = await request(api, 'POST', AUTH_ROUTES.logout, { cookie: current.cookie });
    expect(retried.status).toBe(204);
    expect(retried.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await stateOf(current.token)).toEqual({ revokedInDb: true, mark: 'revoked' });
  });

  it('no log record holds an e-mail address, a password, a token, its hash, a User-Agent or a connection URL', () => {
    const all = logs.join('\n');
    expect(all).not.toContain('example.test');
    expect(all).not.toContain(PASSWORD);
    expect(all).not.toContain('Mozilla');
    for (const secret of secrets) {
      expect(all).not.toContain(secret);
      expect(all).not.toContain(sha256(secret));
    }
    expect(all).not.toMatch(/(postgres(ql)?|redis|smtp):\/\//);
  });
});
