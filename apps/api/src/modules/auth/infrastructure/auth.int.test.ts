import 'reflect-metadata';
import { createHash, randomUUIDv7 } from 'node:crypto';
import { Controller, Get, type INestApplication, Module, UseGuards } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPostgres, startRedis, type TestPostgres, type TestRedis } from '../../../../test/containers/preset.js';
import { sqlVerdict } from '../../../../test/containers/sql-verdict.js';
import { configureApp } from '../../../app.setup.js';
import { createPrismaClient, type PrismaClient } from '../../../platform/database/prisma-client.js';
import { DATABASE_ENV } from '../../../platform/database/prisma.service.js';
import { CurrentUser } from '../../../platform/http/session/current-user.decorator.js';
import { SESSION_COOKIE_ENV } from '../../../platform/http/session/session-cookie.module.js';
import { SessionGuard } from '../../../platform/http/session/session.guard.js';
import { createApiLogger } from '../../../platform/observability/logger.js';
import { REDIS_ENV } from '../../../platform/redis/redis.service.js';
import { CLOCK } from '../../../shared/clock.js';
import { SESSION_VALIDATOR, type AuthenticatedSession, type SessionValidator } from '../../../shared/session-validator.js';
import { USERS_FACADE, type UsersFacade } from '../../users/index.js';
import { AuthModule } from '../auth.module.js';
import { AUTH_FACADE, type AuthFacade } from '../application/facade/auth.facade.js';
import { CredentialsService } from '../application/credentials.service.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from '../application/ports/credential-repository.port.js';
import { SESSION_CACHE } from '../application/ports/session-cache.port.js';
import { SESSION_REPOSITORY, type SessionRepository } from '../application/ports/session-repository.port.js';
import { SessionsService } from '../application/sessions.service.js';
import { SESSION_ABSOLUTE_LIFETIME_MS, SESSION_IDLE_TIMEOUT_MS } from '../domain/session.js';
import { describeCredentialRepositoryContract } from '../tests/credential-repository.contract.js';
import { FakeClock } from '../tests/fakes.js';
import { describeSessionCacheContract } from '../tests/session-cache.contract.js';
import { describeSessionRepositoryContract, newSession } from '../tests/session-repository.contract.js';

/*
 * The `auth` module against a real, clean PostgreSQL 18 and Redis 8 (Testcontainers): the adapters pass their
 * port contracts, and credentials, sessions, the cache protocol, SessionGuard and @CurrentUser work end to end —
 * wired exactly as in the application (AuthModule → UsersModule, DatabaseModule, RedisModule), with the
 * containers' URLs instead of the environment's and a fake clock for expiry. Outages are simulated with a second
 * application whose Redis or PostgreSQL URL points at a closed port.
 */
const DAY = 86_400_000;
const CLOSED_PORT_REDIS = 'redis://127.0.0.1:1';
const CLOSED_PORT_DATABASE = 'postgresql://riftroom@127.0.0.1:1/riftroom';
const COOKIE = '__Host-rr_session';

@Controller('auth-test')
class GuardedController {
  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentUser() session: AuthenticatedSession): AuthenticatedSession {
    return session;
  }
}

/** A consumer module, as a Stage 6.4 controller module will be: imports AuthModule, guards its routes. */
@Module({ imports: [AuthModule], controllers: [GuardedController] })
class GuardedModule {}

let database: TestPostgres | undefined;
let redisServer: TestRedis | undefined;
let observer: PrismaClient | undefined;
let redis: Redis | undefined;
let app: INestApplication | undefined;
let baseUrl = '';
const clock = new FakeClock();
const logLines: string[] = [];

async function compile(env: { databaseUrl: string; redisUrl: string }): Promise<TestingModule> {
  return Test.createTestingModule({ imports: [GuardedModule] })
    .overrideProvider(DATABASE_ENV)
    .useValue({ DATABASE_URL: env.databaseUrl })
    .overrideProvider(REDIS_ENV)
    .useValue({ REDIS_URL: env.redisUrl })
    .overrideProvider(SESSION_COOKIE_ENV)
    .useValue({})
    .overrideProvider(CLOCK)
    .useValue(clock)
    .compile();
}

beforeAll(async () => {
  [database, redisServer] = await Promise.all([startPostgres(), startRedis()]);
  observer = createPrismaClient({ connectionString: database.url });
  redis = new Redis(redisServer.url, { connectionName: 'riftroom-test-observer', lazyConnect: true });
  const moduleRef = await compile({ databaseUrl: database.url, redisUrl: redisServer.url });
  app = configureApp(moduleRef.createNestApplication({ logger: false }), {
    logger: createApiLogger({ write: (line: string) => void logLines.push(line) }),
  });
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
  // The observer connects explicitly: expect.poll() is not allowed in hooks.
  await redis.connect();
  expect(await redis.ping()).toBe('PONG');
});

afterAll(async () => {
  try {
    await app?.close();
  } finally {
    try {
      await observer?.$disconnect();
      redis?.disconnect();
    } finally {
      await Promise.all([database?.stop(), redisServer?.stop()]);
    }
  }
});

const get = <T>(token: symbol | (abstract new (...args: never[]) => T)): T => app!.get(token as never, { strict: false });
const users = (): UsersFacade => get(USERS_FACADE);
const sessions = (): SessionsService => get(SessionsService);
const credentials = (): CredentialsService => get(CredentialsService);
const sha256 = (token: string) => createHash('sha256').update(token).digest('hex');
const me = (token: string) => fetch(`${baseUrl}/api/auth-test/me`, { headers: { Cookie: `${COOKIE}=${token}` } });

let counter = 0;
async function newUser({ verified = true }: { verified?: boolean } = {}): Promise<string> {
  counter += 1;
  const account = await users().create({ email: `user${counter}-${randomUUIDv7()}@example.test`, handle: `user_${counter}_${Date.now()}`, displayName: 'Тест' });
  if (verified) await users().markEmailVerified(account.id, clock.now());
  return account.id;
}

/** A syntactically valid Argon2id PHC string (what the CHECK constraint admits). */
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaA';
/** What PostgreSQL says to a statement, with no lasting effect (test/containers/sql-verdict.ts). */
const verdict = (statement: string) => sqlVerdict(observer!, statement);

/** Everything Redis holds, keys and values, as one string. */
async function redisDump(): Promise<string> {
  const keys = await redis!.keys('*');
  const values = await Promise.all(keys.map((key) => redis!.get(key)));
  return JSON.stringify({ keys, values });
}

describeCredentialRepositoryContract('Prisma on PostgreSQL 18', () => get(CREDENTIAL_REPOSITORY), newUser);
describeSessionRepositoryContract('Prisma on PostgreSQL 18', () => get(SESSION_REPOSITORY), newUser);
describeSessionCacheContract('Redis 8', () => get(SESSION_CACHE));

describe('credentials on PostgreSQL 18', () => {
  it('stores only an Argon2id hash; the password verifies, a wrong one does not', async () => {
    const userId = await newUser();
    await credentials().setPassword(userId, 'Пароль-для-інтеграції 2026');

    const rows = await observer!.$queryRaw<{ hash: string }[]>`SELECT password_hash AS hash FROM auth.credentials WHERE user_id = ${userId}::uuid`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(rows[0]!.hash).not.toContain('Пароль');
    expect(await credentials().verifyPassword(userId, 'Пароль-для-інтеграції 2026')).toBe(true);
    expect(await credentials().verifyPassword(userId, 'пароль-для-інтеграції 2026')).toBe(false);
  });

  it('the database refuses anything but an Argon2id hash (no plain password by mistake)', async () => {
    const userId = await newUser();
    expect(await verdict(`INSERT INTO auth.credentials (user_id, password_hash) VALUES ('${userId}', 'plain password')`)).toBe(
      '23514 credentials_password_hash_argon2id',
    );
    expect(await verdict(`INSERT INTO auth.credentials (user_id, password_hash) VALUES ('${userId}', '${HASH}')`)).toBe('accepted');
  });
});

describe('foreign keys auth → users.users, through the module adapters', () => {
  // The constraints themselves — definitions, refusals, RESTRICT on delete, fresh install and upgrade from
  // Stage 5 data — are tested at the database level, outside any module: test/containers/auth-users-foreign-keys.int.test.ts.
  it('the adapters cannot store a credential or a session of an account that does not exist; nothing is left behind', async () => {
    const missing = randomUUIDv7();
    await expect(get<CredentialRepository>(CREDENTIAL_REPOSITORY).save(missing, HASH)).rejects.toThrow();
    await expect(get<SessionRepository>(SESSION_REPOSITORY).add(newSession({ userId: missing }))).rejects.toThrow();
    await expect(sessions().start(missing)).rejects.toThrow();
    await expect(credentials().setPassword(missing, 'Пароль-без-акаунта 2026')).rejects.toThrow();
    const [left] = await observer!.$queryRaw<{ credentials: number; sessions: number }[]>`
      SELECT (SELECT count(*)::int FROM auth.credentials WHERE user_id = ${missing}::uuid) AS credentials,
             (SELECT count(*)::int FROM auth.sessions WHERE user_id = ${missing}::uuid) AS sessions`;
    expect(left).toEqual({ credentials: 0, sessions: 0 });
  });
});

describe('sessions on PostgreSQL 18 + Redis 8', () => {
  it('a session works through SessionGuard and @CurrentUser; only token hashes are stored, in the database and in Redis', async () => {
    const userId = await newUser();
    const { token, sessionId } = await sessions().start(userId, { ip: '198.51.100.4', userAgent: 'Firefox/150' });

    const response = await me(token);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ userId, sessionId });

    const [row] = await observer!.$queryRaw<{ hash: string; ip: string; agent: string; text: string }[]>`
      SELECT token_hash AS hash, host(ip) AS ip, user_agent AS agent, s::text AS text FROM auth.sessions s WHERE id = ${sessionId}::uuid`;
    expect(row).toMatchObject({ hash: sha256(token), ip: '198.51.100.4', agent: 'Firefox/150' });
    expect(row!.text).not.toContain(token);
    expect(await redis!.exists(`session:${sha256(token)}`)).toBe(1);
    expect(await redisDump()).not.toContain(token);
    expect(logLines.join('\n')).not.toContain(token);
  });

  it('a limited session never grants access to guarded routes while email is unverified', async () => {
    const userId = await newUser({ verified: false });
    const { token } = await sessions().start(userId);
    expect((await me(token)).status).toBe(401);
    await users().markEmailVerified(userId, clock.now());
    expect((await me(token)).status).toBe(200);
  });

  it('the cache entry lives at most 5 minutes', async () => {
    const { token } = await sessions().start(await newUser());
    await sessions().validate(token);
    const ttl = await redis!.ttl(`session:${sha256(token)}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(300);
  });

  it('no cookie, a garbage or an unknown token: 401', async () => {
    expect((await fetch(`${baseUrl}/api/auth-test/me`)).status).toBe(401);
    expect((await me('garbage')).status).toBe(401);
    expect((await me(createHash('sha256').update(randomUUIDv7()).digest('base64url'))).status).toBe(401);
  });

  it('revocation: a mark replaces the cache entry first, then revoked_at; the session is refused at once', async () => {
    const userId = await newUser();
    const { token, sessionId } = await sessions().start(userId);
    expect((await me(token)).status).toBe(200); // cached as valid

    await sessions().revoke(sessionId, userId);

    expect(await redis!.get(`session:${sha256(token)}`)).toBe('revoked');
    const markTtl = await redis!.ttl(`session:${sha256(token)}`);
    expect(markTtl).toBeGreaterThan(0);
    expect(markTtl).toBeLessThanOrEqual(300);
    const [row] = await observer!.$queryRaw<{ revoked: boolean }[]>`SELECT revoked_at IS NOT NULL AS revoked FROM auth.sessions WHERE id = ${sessionId}::uuid`;
    expect(row!.revoked).toBe(true);
    expect((await me(token)).status).toBe(401);
    await redis!.del(`session:${sha256(token)}`); // the mark expired: the database still says revoked
    expect((await me(token)).status).toBe(401);
  });

  it('expiry: a still-cached entry of a session idle for 30 days is refused (the times decide, not the cache)', async () => {
    const { token } = await sessions().start(await newUser());
    expect((await me(token)).status).toBe(200);
    expect(await redis!.exists(`session:${sha256(token)}`)).toBe(1);

    clock.advance(SESSION_IDLE_TIMEOUT_MS); // the fake clock only moves forward; later tests start new sessions
    expect(await redis!.exists(`session:${sha256(token)}`)).toBe(1); // the stale entry is still there
    expect((await me(token)).status).toBe(401);
    await redis!.del(`session:${sha256(token)}`);
    expect((await me(token)).status).toBe(401);
  });

  it('activity keeps a session alive — last_seen_at moves — but never past 90 days', async () => {
    const { token, sessionId } = await sessions().start(await newUser());
    for (let week = 1; week <= 12; week += 1) {
      clock.advance(7 * DAY);
      await redis!.del(`session:${sha256(token)}`);
      expect(await sessions().validate(token)).not.toBeNull();
    }
    const [row] = await observer!.$queryRaw<{ seen: Date; created: Date }[]>`
      SELECT last_seen_at AS seen, created_at AS created FROM auth.sessions WHERE id = ${sessionId}::uuid`;
    expect(row!.seen.getTime() - row!.created.getTime()).toBe(84 * DAY);
    clock.advance(SESSION_ABSOLUTE_LIFETIME_MS - 84 * DAY);
    await redis!.del(`session:${sha256(token)}`);
    expect(await sessions().validate(token)).toBeNull();
  });

  it('revokeUserSessions ends every other session of the user, and only those', async () => {
    const userId = await newUser();
    const [a, b, keep] = [await sessions().start(userId), await sessions().start(userId), await sessions().start(userId)];
    const stranger = await sessions().start(await newUser());
    await Promise.all([a, b, keep, stranger].map(({ token }) => sessions().validate(token))); // all cached

    const facade = get<AuthFacade>(AUTH_FACADE);
    expect(await facade.revokeUserSessions(userId, { exceptSessionId: keep.sessionId })).toBe(2);
    expect(get<SessionValidator>(SESSION_VALIDATOR)).toBe(facade);

    expect((await me(a.token)).status).toBe(401);
    expect((await me(b.token)).status).toBe(401);
    expect((await me(keep.token)).status).toBe(200);
    expect((await me(stranger.token)).status).toBe(200);
  });
});

describe('outages (fail closed)', () => {
  it('Redis unreachable: validation falls back to PostgreSQL; revocation fails and revokes nothing', async () => {
    const userId = await newUser();
    const { token, sessionId } = await sessions().start(userId);
    const outage = await compile({ databaseUrl: database!.url, redisUrl: CLOSED_PORT_REDIS });
    await outage.init();
    try {
      const degraded = outage.get(SessionsService, { strict: false });
      expect(await degraded.validate(token)).toEqual({ userId, sessionId });
      await expect(degraded.revoke(sessionId, userId)).rejects.toThrow();
      const [row] = await observer!.$queryRaw<{ revoked: boolean }[]>`SELECT revoked_at IS NOT NULL AS revoked FROM auth.sessions WHERE id = ${sessionId}::uuid`;
      expect(row!.revoked).toBe(false);
    } finally {
      await outage.close();
    }
    // With Redis back, the same revocation succeeds.
    await sessions().revoke(sessionId, userId);
    expect(await sessions().validate(token)).toBeNull();
  });

  it('PostgreSQL unreachable: a cache miss is an error (→ 503), never a pass; a fresh cache entry still answers', async () => {
    const { token: cached } = await sessions().start(await newUser());
    const { token: uncached } = await sessions().start(await newUser());
    await sessions().validate(cached);
    const outage = await compile({ databaseUrl: CLOSED_PORT_DATABASE, redisUrl: redisServer!.url });
    await outage.init();
    try {
      const degraded = outage.get(SessionsService, { strict: false });
      await expect.poll(() => outage.get(SESSION_CACHE, { strict: false }).get(sha256(cached)).then(({ kind }: { kind: string }) => kind), { timeout: 10_000 }).toBe('session');
      expect(await degraded.validate(cached)).not.toBeNull();
      await expect(degraded.validate(uncached)).rejects.toThrow();
    } finally {
      await outage.close();
    }
  });
});

// Last in the file (Vitest runs a file's tests in order): everything above created accounts, credentials and
// sessions, revoked and expired them, and simulated outages.
describe('in the end', () => {
  it('every credential and session belongs to an existing account (asked through UsersFacade, not users.*)', async () => {
    const owners = await observer!.$queryRaw<{ id: string }[]>`
      SELECT user_id::text AS id FROM auth.credentials UNION SELECT user_id::text FROM auth.sessions`;
    expect(owners.length).toBeGreaterThan(0);
    const accounts = await Promise.all(owners.map(({ id }) => users().getById(id)));
    expect(accounts.filter((account) => account === null)).toEqual([]);
  });
});
