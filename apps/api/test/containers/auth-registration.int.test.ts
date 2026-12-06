import 'reflect-metadata';
import { createHash, randomUUIDv7 } from 'node:crypto';
import { createServer, type Server, type Socket } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AUTH_ROUTES } from '@riftroom/contracts';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { EMAIL_TOKEN_REPOSITORY, type EmailTokenRepository } from '../../src/modules/auth/application/ports/email-token-repository.port.js';
import { EMAIL_TOKEN_TTL_MS } from '../../src/modules/auth/domain/email-token.js';
import { VERIFICATION_MAIL_EVENTS, AUTH_MAIL_POLICY, AuthMailOutbox } from '../../src/modules/auth/infrastructure/mail/auth-mail-outbox.js';
import { RedisLoginBackoff } from '../../src/modules/auth/infrastructure/redis/redis-login-backoff.js';
import { rateLimitKey } from '../../src/modules/auth/infrastructure/redis/redis-rate-limiter.js';
import { emailTokenLockKey } from '../../src/modules/auth/infrastructure/persistence/prisma-email-token.repository.js';
import { describeEmailTokenRepositoryContract } from '../../src/modules/auth/tests/email-token-repository.contract.js';
import { USERS_FACADE, type UsersFacade } from '../../src/modules/users/index.js';
import { createPrismaClient, type PrismaClient } from '../../src/platform/database/prisma-client.js';
import { DATABASE_ENV } from '../../src/platform/database/prisma.service.js';
import { MAIL_ENV } from '../../src/platform/mail/mail-transport.js';
import { createApiLogger } from '../../src/platform/observability/logger.js';
import { REDIS_ENV } from '../../src/platform/redis/redis.service.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../src/shared/unit-of-work.js';
import { startMailpit, startPostgres, startRedis, type TestMailpit, type TestPostgres, type TestRedis } from './preset.js';

/*
 * Registration and e-mail verification (Stage 6.3) end to end: the real API (AppModule.forRoot with
 * RIFTROOM_AUTH_HTTP=enabled) on a clean PostgreSQL 18, Redis 8 and Mailpit — real SMTP delivery of synthetic mail to a
 * local catcher, read back through Mailpit's HTTP API. The settings are the containers', never the environment's.
 * Outages: a second API whose SMTP server accepts connections and never answers, a third whose Redis is a closed port.
 */
const PASSWORD = 'довгий пароль 2026';
const ORIGIN = 'http://localhost:5173';
const FROM = 'RiftRoom <no-reply@riftroom.test>';
const CLOSED_PORT_REDIS = 'redis://127.0.0.1:1';
const TOKEN_IN_LINK = new RegExp(`${ORIGIN.replaceAll('.', '\\.')}/verify-email#token=([A-Za-z0-9_-]{43})`);

let database: TestPostgres | undefined;
let redisServer: TestRedis | undefined;
let mailpit: TestMailpit | undefined;
let blackhole: { server: Server; sockets: Set<Socket>; url: string } | undefined;
let sql: PrismaClient | undefined;
let redis: Redis | undefined;
const apps: INestApplication[] = [];
let api = '';
let apiWithStuckMail = '';
let apiWithoutRedis = '';
let main: INestApplication | undefined;
const logs: string[] = [];
const sentTokens: string[] = [];

/**
 * Starts an API. The Redis connection opens after the start without blocking it (RedisService), and until it is up the
 * limiter fails closed (503) — so, as a deployment does, wait until `GET /api/health/ready` says 200 before the tests talk
 * to it. `ready: false` for the API whose Redis is a closed port: it never becomes ready.
 */
async function startApi(env: { redisUrl: string; smtpUrl: string; ready?: boolean }): Promise<{ app: INestApplication; url: string }> {
  const logger = createApiLogger({ write: (line: string) => void logs.push(line) });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot({ logger, authHttp: true })] })
    .overrideProvider(DATABASE_ENV)
    .useValue({ DATABASE_URL: database!.url })
    .overrideProvider(REDIS_ENV)
    .useValue({ REDIS_URL: env.redisUrl })
    .overrideProvider(MAIL_ENV)
    .useValue({ RIFTROOM_SMTP_URL: env.smtpUrl, RIFTROOM_MAIL_FROM: FROM, RIFTROOM_PUBLIC_WEB_ORIGIN: ORIGIN })
    .overrideProvider(AUTH_MAIL_POLICY)
    .useValue({ retryDelaysMs: [100], maxPending: 50, drainTimeoutMs: 1_000 })
    .compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger });
  // Test only: every request comes from 127.0.0.1; X-Forwarded-For lets each act as its own client (per-IP limits).
  (app as NestExpressApplication).set('trust proxy', 'loopback');
  await app.listen(0, '127.0.0.1');
  apps.push(app);
  const url = await app.getUrl();
  if (env.ready !== false) await untilReady(url);
  return { app, url };
}

/** Waits until readiness answers 200 (expect.poll works only inside a test, this runs in beforeAll). */
async function untilReady(url: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  while ((await fetch(`${url}/api/health/ready`)).status !== 200) {
    if (Date.now() > deadline) throw new Error('the API did not become ready within 15 s');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** A TCP server that accepts SMTP connections and never says a word: a stuck mail server. */
async function startBlackhole(): Promise<NonNullable<typeof blackhole>> {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  return { server, sockets, url: `smtp://127.0.0.1:${port}` };
}

beforeAll(async () => {
  [database, redisServer, mailpit, blackhole] = await Promise.all([startPostgres(), startRedis(), startMailpit(), startBlackhole()]);
  sql = createPrismaClient({ connectionString: database.url });
  redis = new Redis(redisServer.url, { lazyConnect: true });
  await redis.connect();
  ({ app: main, url: api } = await startApi({ redisUrl: redisServer.url, smtpUrl: mailpit.smtpUrl }));
  ({ url: apiWithStuckMail } = await startApi({ redisUrl: redisServer.url, smtpUrl: blackhole.url }));
  ({ url: apiWithoutRedis } = await startApi({ redisUrl: CLOSED_PORT_REDIS, smtpUrl: mailpit.smtpUrl, ready: false }));
});

afterAll(async () => {
  try {
    await Promise.allSettled(apps.map((app) => app.close()));
    if (mailpit) await fetch(`${mailpit.apiUrl}/api/v1/messages`, { method: 'DELETE' });
    redis?.disconnect();
    await sql?.$disconnect();
    for (const socket of blackhole?.sockets ?? []) socket.destroy();
    await new Promise((resolve) => (blackhole ? blackhole.server.close(resolve) : resolve(undefined)));
  } finally {
    await Promise.all([database?.stop(), redisServer?.stop(), mailpit?.stop()]);
  }
});

let client = 0;
async function post(base: string, path: string, body: unknown, ip?: string, cookie?: string) {
  client += 1;
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
      'x-forwarded-for': ip ?? `10.1.${Math.floor(client / 250)}.${(client % 250) + 1}`,
      ...(cookie === undefined ? {} : { cookie }),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, text: await response.text(), headers: response.headers };
}

interface MailpitSummary {
  readonly ID: string;
  readonly To: readonly { readonly Address: string }[];
}

async function mailsTo(address: string): Promise<MailpitSummary[]> {
  const response = await fetch(`${mailpit!.apiUrl}/api/v1/messages?limit=500`);
  const { messages } = (await response.json()) as { messages: MailpitSummary[] };
  return messages.filter(({ To }) => To.some(({ Address }) => Address === address));
}

/** The token of the newest mail to `address`, once `count` mails have arrived there. */
async function tokenFromMail(address: string, count = 1): Promise<string> {
  await expect.poll(async () => (await mailsTo(address)).length, { timeout: 15_000, interval: 100 }).toBeGreaterThanOrEqual(count);
  const [newest] = await mailsTo(address);
  const message = (await (await fetch(`${mailpit!.apiUrl}/api/v1/message/${newest!.ID}`)).json()) as { Text: string; Subject: string; From: { Address: string } };
  expect(message.Subject).toBe('RiftRoom: підтвердьте адресу електронної пошти');
  expect(message.From.Address).toBe('no-reply@riftroom.test');
  const token = TOKEN_IN_LINK.exec(message.Text)?.[1];
  expect(token).toBeDefined();
  sentTokens.push(token!);
  return token!;
}

const sha256 = (token: string) => createHash('sha256').update(token, 'ascii').digest('hex');
const registration = (name: string) => ({ email: `${name}@example.test`, handle: name.replaceAll('.', '_'), password: PASSWORD });

async function accountRows(email: string) {
  return sql!.$queryRaw<{ id: string; verified: boolean; credentials: number; tokens: number; live: number }[]>`
    SELECT u.id::text AS id, u.email_verified_at IS NOT NULL AS verified,
           (SELECT count(*)::int FROM auth.credentials c WHERE c.user_id = u.id) AS credentials,
           (SELECT count(*)::int FROM auth.email_tokens t WHERE t.user_id = u.id) AS tokens,
           (SELECT count(*)::int FROM auth.email_tokens t WHERE t.user_id = u.id AND t.used_at IS NULL AND t.superseded_at IS NULL) AS live
    FROM users.users u WHERE u.email = ${email}`;
}

/**
 * Makes a user's stored tokens `ms` older (negative: newer). Token times come from PostgreSQL's clock, read by the
 * repository after its lock — they cannot be set, so the test moves the rows instead of the clock.
 */
async function ageTokens(userId: string, ms: number): Promise<void> {
  const shift = `${ms} milliseconds`;
  await sql!.$executeRaw`
    UPDATE auth.email_tokens SET created_at = created_at - ${shift}::interval, expires_at = expires_at - ${shift}::interval,
      used_at = used_at - ${shift}::interval, superseded_at = superseded_at - ${shift}::interval
    WHERE user_id = ${userId}::uuid`;
}

describe('registration and verification over PostgreSQL, Redis and Mailpit', () => {
  it('registers: 202, one account + Argon2id credential + one hashed token, and a real mail with the link', async () => {
    const answer = await post(api, AUTH_ROUTES.register, { ...registration('anna.k'), email: ' Anna.K@Example.TEST ' });
    expect(answer.status).toBe(202);
    expect(JSON.parse(answer.text)).toEqual({ status: 'accepted' });
    expect(answer.headers.get('set-cookie')).toBeNull();

    const token = await tokenFromMail('anna.k@example.test');
    const [row] = await accountRows('anna.k@example.test');
    expect(row).toMatchObject({ verified: false, credentials: 1, tokens: 1, live: 1 });
    const [stored] = await sql!.$queryRaw<{ token_hash: string; ttl_ms: number }[]>`
      SELECT token_hash, (extract(epoch FROM expires_at - created_at) * 1000)::int AS ttl_ms FROM auth.email_tokens WHERE user_id = ${row!.id}::uuid`;
    expect(stored).toEqual({ token_hash: sha256(token), ttl_ms: EMAIL_TOKEN_TTL_MS });
    const [hash] = await sql!.$queryRaw<{ password_hash: string }[]>`SELECT password_hash FROM auth.credentials WHERE user_id = ${row!.id}::uuid`;
    expect(hash!.password_hash).toMatch(/^\$argon2id\$/);
  });

  it('verifies with POST: 200, the address is verified and the token used — again 200, nothing changes; GET does nothing', async () => {
    await post(api, AUTH_ROUTES.register, registration('bohdan'));
    const token = await tokenFromMail('bohdan@example.test');

    expect((await fetch(`${api}${AUTH_ROUTES.verifyEmail}?token=${token}`)).status).toBe(404);
    expect((await accountRows('bohdan@example.test'))[0]!.verified).toBe(false);

    const first = await post(api, AUTH_ROUTES.verifyEmail, { token });
    expect(first.status).toBe(200);
    expect(JSON.parse(first.text)).toEqual({ status: 'verified' });
    const [after] = await sql!.$queryRaw<{ verified_at: Date; used_at: Date }[]>`
      SELECT u.email_verified_at AS verified_at, t.used_at FROM users.users u JOIN auth.email_tokens t ON t.user_id = u.id WHERE u.email = 'bohdan@example.test'`;
    expect(after!.verified_at).toEqual(after!.used_at);

    expect((await post(api, AUTH_ROUTES.verifyEmail, { token })).text).toBe(first.text);
    const [again] = await sql!.$queryRaw<{ verified_at: Date; used_at: Date }[]>`
      SELECT u.email_verified_at AS verified_at, t.used_at FROM users.users u JOIN auth.email_tokens t ON t.user_id = u.id WHERE u.email = 'bohdan@example.test'`;
    expect(again).toEqual(after);
  });

  it('an address that has an account: the same 202, byte for byte; nothing stored, no second mail', async () => {
    const first = await post(api, AUTH_ROUTES.register, registration('dup.user'));
    await tokenFromMail('dup.user@example.test');
    const second = await post(api, AUTH_ROUTES.register, { ...registration('dup.user'), email: 'DUP.USER@example.test', handle: 'dup_other' });

    expect(second.status).toBe(first.status);
    expect(second.text).toBe(first.text);
    // A later mail to another address proves the queue has moved on past the duplicate.
    await post(api, AUTH_ROUTES.register, registration('dup.marker'));
    await tokenFromMail('dup.marker@example.test');
    expect(await mailsTo('dup.user@example.test')).toHaveLength(1);
    expect((await accountRows('dup.user@example.test'))[0]).toMatchObject({ credentials: 1, tokens: 1 });
    expect(await sql!.$queryRaw`SELECT 1 FROM users.profiles WHERE handle = 'dup_other'`).toEqual([]);
  });

  it('two concurrent registrations of one address: both 202, exactly one account, one credential, one token', async () => {
    const answers = await Promise.all([
      post(api, AUTH_ROUTES.register, { ...registration('race.one'), email: 'race@example.test' }),
      post(api, AUTH_ROUTES.register, { ...registration('race.two'), email: 'race@example.test' }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([202, 202]);
    expect(answers[0]!.text).toBe(answers[1]!.text);
    expect(await accountRows('race@example.test')).toEqual([expect.objectContaining({ credentials: 1, tokens: 1, live: 1 })]);
  });

  it('concurrent verifications of one token: all 200, consumed exactly once', async () => {
    await post(api, AUTH_ROUTES.register, registration('many.clicks'));
    const token = await tokenFromMail('many.clicks@example.test');
    const answers = await Promise.all(Array.from({ length: 8 }, () => post(api, AUTH_ROUTES.verifyEmail, { token })));
    expect(answers.map(({ status }) => status)).toEqual(Array(8).fill(200));
    const [row] = await sql!.$queryRaw<{ used: number }[]>`SELECT count(*)::int AS used FROM auth.email_tokens WHERE token_hash = ${sha256(token)} AND used_at IS NOT NULL`;
    expect(row!.used).toBe(1);
  });

  it('resend supersedes: concurrent resends leave exactly one live token; only the newest link works', async () => {
    await post(api, AUTH_ROUTES.register, registration('resend.me'));
    const first = await tokenFromMail('resend.me@example.test');
    const answers = await Promise.all([1, 2].map(() => post(api, AUTH_ROUTES.resendVerification, { email: 'resend.me@example.test' })));
    expect(answers.map(({ status }) => status)).toEqual([202, 202]);
    expect((await accountRows('resend.me@example.test'))[0]).toMatchObject({ tokens: 3, live: 1 });

    await expect.poll(async () => (await mailsTo('resend.me@example.test')).length, { timeout: 15_000 }).toBe(3);
    const [live] = await sql!.$queryRaw<{ token_hash: string }[]>`
      SELECT t.token_hash FROM auth.email_tokens t JOIN users.users u ON u.id = t.user_id
      WHERE u.email = 'resend.me@example.test' AND t.used_at IS NULL AND t.superseded_at IS NULL`;
    expect((await post(api, AUTH_ROUTES.verifyEmail, { token: first })).status).toBe(400);
    expect(live!.token_hash).not.toBe(sha256(first));
  });

  it('resend answers the same 202 for an unknown, an unverified and a verified address', async () => {
    const unknown = await post(api, AUTH_ROUTES.resendVerification, { email: 'nobody.at.all@example.test' });
    const verified = await post(api, AUTH_ROUTES.resendVerification, { email: 'bohdan@example.test' });
    expect([unknown.status, verified.status]).toEqual([202, 202]);
    expect(verified.text).toBe(unknown.text);
    expect(await mailsTo('nobody.at.all@example.test')).toEqual([]);
  });

  it('a link stops working 24 hours after issue', async () => {
    await post(api, AUTH_ROUTES.register, registration('late.click'));
    const token = await tokenFromMail('late.click@example.test');
    await ageTokens((await accountRows('late.click@example.test'))[0]!.id, EMAIL_TOKEN_TTL_MS);
    const answer = await post(api, AUTH_ROUTES.verifyEmail, { token });
    expect(answer.status).toBe(400);
    expect(JSON.parse(answer.text)).toEqual({ error: { code: 'INVALID_VERIFICATION_TOKEN', message: 'The link is invalid or has expired.' } });
    expect((await accountRows('late.click@example.test'))[0]!.verified).toBe(false);
  });

  it('limits in Redis: the 4th resend of an address within the hour is 429 with Retry-After; keys hold only hashes and expire', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) statuses.push((await post(api, AUTH_ROUTES.resendVerification, { email: 'limit.me@example.test' })).status);
    expect(statuses).toEqual([202, 202, 202, 429]);
    const limited = await post(api, AUTH_ROUTES.resendVerification, { email: 'LIMIT.ME@example.test' });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(3500);

    const keys = await redis!.keys('*');
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(key).toMatch(/^ratelimit:(register|resend|verify):(ip|email):[0-9a-f]{64}$/);
      const ttl = await redis!.ttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(3600);
    }
  });

  it('a stuck mail server never holds the request or its transaction: 202 at once, rows committed; a resend recovers', async () => {
    const started = Date.now();
    const answer = await post(apiWithStuckMail, AUTH_ROUTES.register, registration('stuck.mail'));
    expect(answer.status).toBe(202);
    expect(Date.now() - started).toBeLessThan(3_000);
    expect((await accountRows('stuck.mail@example.test'))[0]).toMatchObject({ verified: false, credentials: 1, tokens: 1 });

    // Greeting timeout, one retry, greeting timeout again — then one fixed event, without address or token.
    await expect
      .poll(() => logs.some((line) => line.includes(VERIFICATION_MAIL_EVENTS.failed)), { timeout: 30_000, interval: 250 })
      .toBe(true);
    const failed = logs.find((line) => line.includes(VERIFICATION_MAIL_EVENTS.failed))!;
    expect(JSON.parse(failed)).toMatchObject({ level: 'warn', event: VERIFICATION_MAIL_EVENTS.failed, attempts: 2 });

    // Recovery (AUTH-2): the account is there, unverified; a resend through a working mail server delivers a new link.
    expect((await post(api, AUTH_ROUTES.resendVerification, { email: 'stuck.mail@example.test' })).status).toBe(202);
    const token = await tokenFromMail('stuck.mail@example.test');
    expect((await post(api, AUTH_ROUTES.verifyEmail, { token })).status).toBe(200);
    expect((await accountRows('stuck.mail@example.test'))[0]!.verified).toBe(true);
  }, 60_000);

  it('Redis down: registration and resend are refused with 503 (fail closed) and no account is created', async () => {
    const register = await post(apiWithoutRedis, AUTH_ROUTES.register, registration('no.redis'));
    expect(register.status).toBe(503);
    expect(JSON.parse(register.text)).toEqual({ error: { code: 'SERVICE_UNAVAILABLE', message: 'The service is temporarily unavailable.' } });
    expect((await post(apiWithoutRedis, AUTH_ROUTES.resendVerification, { email: 'anna.k@example.test' })).status).toBe(503);
    expect(await accountRows('no.redis@example.test')).toEqual([]);
  });

  it('no log record holds an e-mail address, the password, a token or a connection URL', () => {
    const all = logs.join('\n');
    expect(all).not.toContain('example.test');
    expect(all).not.toContain(PASSWORD);
    for (const token of sentTokens) {
      expect(all).not.toContain(token);
      expect(all).not.toContain(sha256(token));
    }
    expect(all).not.toContain(database!.url);
    expect(all).not.toMatch(/(postgres(ql)?|redis|smtp):\/\//);
  });
});

describe('PrismaEmailTokenRepository passes the port contract on PostgreSQL 18', () => {
  describeEmailTokenRepositoryContract(
    'Prisma',
    () => main!.get<EmailTokenRepository>(EMAIL_TOKEN_REPOSITORY, { strict: false }),
    async () => {
      const users = main!.get<UsersFacade>(USERS_FACADE, { strict: false });
      const suffix = Math.random().toString(36).slice(2, 10);
      return (await users.create({ email: `contract.${suffix}@example.test`, handle: `contract_${suffix}`, displayName: 'Contract' })).id;
    },
    ageTokens,
    (work) => main!.get<UnitOfWork>(UNIT_OF_WORK, { strict: false }).run(work),
  );
});

/** The client of an interactive transaction. */
type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];
type HeldLock = { readonly tx: Promise<Tx>; release(): Promise<void> };

function holdTokenLock(userId: string): HeldLock {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held!: (tx: Tx) => void;
  const tx = new Promise<Tx>((resolve) => (held = resolve));
  const done = sql!.$transaction(
    async (locked) => {
      await locked.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${emailTokenLockKey('verify_email', userId)}::text, 0))`;
      held(locked);
      await released;
    },
    { timeout: 30_000, maxWait: 5_000 },
  );
  return {
    tx,
    async release() {
      release();
      await done;
    },
  };
}

/** Transactions waiting for the user's token lock (a bigint advisory key: classid = high half, objid = low half). */
async function lockWaiters(userId: string): Promise<number> {
  const [row] = await sql!.$queryRaw<{ n: number }[]>`
    WITH k AS (SELECT hashtextextended(${emailTokenLockKey('verify_email', userId)}::text, 0) AS key)
    SELECT count(*)::int AS n FROM pg_locks, k
    WHERE locktype = 'advisory' AND NOT granted AND objsubid = 1
      AND classid = ((k.key >> 32) & 4294967295)::oid AND objid = (k.key & 4294967295)::oid`;
  return row!.n;
}

const untilWaiting = (userId: string, count: number) =>
  expect.poll(() => lockWaiters(userId), { timeout: 10_000, interval: 20 }).toBe(count);

/** Every mail handed to the outbox has been delivered (or given up): Mailpit's count is final. */
const mailSettled = () => main!.get(AuthMailOutbox, { strict: false }).settled();

async function registered(name: string): Promise<{ email: string; userId: string; token: string }> {
  const email = `${name}@example.test`;
  expect((await post(api, AUTH_ROUTES.register, registration(name))).status).toBe(202);
  const token = await tokenFromMail(email);
  return { email, userId: (await accountRows(email))[0]!.id, token };
}

async function tokensOf(userId: string) {
  return sql!.$queryRaw<{ hash: string; created: Date; superseded: Date | null; used: Date | null }[]>`
    SELECT token_hash AS hash, created_at AS created, superseded_at AS superseded, used_at AS used
    FROM auth.email_tokens WHERE user_id = ${userId}::uuid`;
}

/*
 * One account's resends and verifications are serialised by the repository's per-user advisory lock. To make the
 * interleavings deterministic, the test holds that very lock in its own transaction, lets the requests queue up behind
 * it — confirmed in pg_locks, in a known order — and only then releases it. PostgreSQL grants a contended lock to its
 * waiters in the order they asked.
 */
describe('one account, concurrent requests: serialised by the token lock, in a deterministic order', () => {
  it('a resend that waited for the lock takes its time after it: never older than a token committed meanwhile', async () => {
    const { email, userId, token: first } = await registered('lock.time');
    const lock = holdTokenLock(userId);
    const tx = await lock.tx;

    const resend = post(api, AUTH_ROUTES.resendVerification, { email });
    await untilWaiting(userId, 1);
    // A competing issue commits while the resend waits — at a time later than the resend's start.
    const competing = sha256(randomUUIDv7());
    await tx.$executeRaw`
      UPDATE auth.email_tokens SET superseded_at = date_trunc('milliseconds', clock_timestamp())
      WHERE user_id = ${userId}::uuid AND used_at IS NULL AND superseded_at IS NULL`;
    await tx.$executeRaw`
      INSERT INTO auth.email_tokens (id, user_id, purpose, token_hash, created_at, expires_at)
      VALUES (${randomUUIDv7()}::uuid, ${userId}::uuid, 'verify_email', ${competing},
              date_trunc('milliseconds', clock_timestamp()), date_trunc('milliseconds', clock_timestamp()) + interval '24 hours')`;
    await lock.release();

    expect((await resend).status).toBe(202);
    const rows = await tokensOf(userId);
    expect(rows).toHaveLength(3);
    const theirs = rows.find((row) => row.hash === competing);
    const ours = rows.find((row) => row.hash !== competing && row.hash !== sha256(first));
    expect(ours!.created.getTime()).toBeGreaterThanOrEqual(theirs!.created.getTime());
    expect(theirs!.superseded).toEqual(ours!.created);
    expect(rows.filter((row) => row.used === null && row.superseded === null)).toEqual([ours]);

    const mailed = await tokenFromMail(email, 2);
    expect(sha256(mailed)).toBe(ours!.hash);
    expect((await post(api, AUTH_ROUTES.verifyEmail, { token: first })).status).toBe(400);
    expect((await post(api, AUTH_ROUTES.verifyEmail, { token: mailed })).status).toBe(200);
  });

  it('verification first, resend second: the resend decides again under the lock — no link, no mail, the same 202', async () => {
    const { email, userId, token } = await registered('verify.first');
    const lock = holdTokenLock(userId);
    await lock.tx;

    const verify = post(api, AUTH_ROUTES.verifyEmail, { token });
    await untilWaiting(userId, 1);
    // The resend has passed its first look-up (unverified) and waits inside its unit of work.
    const resend = post(api, AUTH_ROUTES.resendVerification, { email });
    await untilWaiting(userId, 2);
    await lock.release();

    const [verified, resent] = await Promise.all([verify, resend]);
    expect(verified.status).toBe(200);
    expect(resent.status).toBe(202);
    expect(JSON.parse(resent.text)).toEqual({ status: 'accepted' });
    expect((await accountRows(email))[0]).toMatchObject({ verified: true, tokens: 1, live: 0 });
    const [row] = await tokensOf(userId);
    const [user] = await sql!.$queryRaw<{ verified_at: Date }[]>`SELECT email_verified_at AS verified_at FROM users.users WHERE id = ${userId}::uuid`;
    expect(user!.verified_at).toEqual(row!.used);

    await mailSettled();
    expect(await mailsTo(email)).toHaveLength(1);
  });

  it('resend first, verification second: the waiting link was superseded — 400, still unverified; the new link works', async () => {
    const { email, userId, token: first } = await registered('resend.first');
    const lock = holdTokenLock(userId);
    await lock.tx;

    const resend = post(api, AUTH_ROUTES.resendVerification, { email });
    await untilWaiting(userId, 1);
    const verify = post(api, AUTH_ROUTES.verifyEmail, { token: first });
    await untilWaiting(userId, 2);
    await lock.release();

    const [resent, refused] = await Promise.all([resend, verify]);
    expect(resent.status).toBe(202);
    expect(refused.status).toBe(400);
    expect(JSON.parse(refused.text)).toEqual({ error: { code: 'INVALID_VERIFICATION_TOKEN', message: 'The link is invalid or has expired.' } });
    expect((await accountRows(email))[0]).toMatchObject({ verified: false, tokens: 2, live: 1 });
    const rows = await tokensOf(userId);
    const old = rows.find((row) => row.hash === sha256(first));
    const current = rows.find((row) => row.hash !== sha256(first));
    expect(old).toMatchObject({ hash: sha256(first), used: null, superseded: current!.created });

    const second = await tokenFromMail(email, 2);
    expect(sha256(second)).toBe(current!.hash);
    expect((await post(api, AUTH_ROUTES.verifyEmail, { token: second })).status).toBe(200);
  });
});

describe('sign-in and sign-out over PostgreSQL and Redis', () => {
  it('uses only an HttpOnly cookie and revokes the presented session, not the other sessions', async () => {
    const { email, token: verification } = await registered('login.session');
    const request = { email, password: PASSWORD };
    const limited = await post(api, AUTH_ROUTES.login, request);
    expect(limited.status).toBe(200);
    expect(JSON.parse(limited.text)).toEqual({ status: 'verification_required' });
    const setCookie = limited.headers.get('set-cookie')!;
    expect(setCookie).toMatch(/^__Host-rr_session=[A-Za-z0-9_-]{43};/);
    expect(setCookie).toContain('HttpOnly; Secure; SameSite=Lax');
    expect(setCookie).not.toContain('Domain=');
    const first = setCookie.split(';')[0]!;
    const firstToken = first.slice('__Host-rr_session='.length);
    expect((await post(api, AUTH_ROUTES.verifyEmail, { token: verification })).status).toBe(200);

    const verified = await post(api, AUTH_ROUTES.login, request);
    expect(verified.status).toBe(200);
    expect(JSON.parse(verified.text)).toEqual({ status: 'authenticated' });
    const secondToken = verified.headers.get('set-cookie')!.split(';')[0]!.slice('__Host-rr_session='.length);
    expect(secondToken).not.toBe(firstToken);

    const unavailable = await post(apiWithoutRedis, AUTH_ROUTES.logout, {}, undefined, first);
    expect(unavailable.status).toBe(503);
    expect(unavailable.headers.get('set-cookie')).toBeNull();

    const logout = await post(api, AUTH_ROUTES.logout, {}, undefined, first);
    expect(logout.status).toBe(204);
    expect(logout.text).toBe('');
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
    const sessions = await sql!.$queryRaw<{ hash: string; revoked: boolean }[]>`
      SELECT token_hash AS hash, revoked_at IS NOT NULL AS revoked
      FROM auth.sessions WHERE token_hash IN (${sha256(firstToken)}, ${sha256(secondToken)})`;
    expect(sessions).toHaveLength(2);
    expect(sessions).toContainEqual({ hash: sha256(firstToken), revoked: true });
    expect(sessions).toContainEqual({ hash: sha256(secondToken), revoked: false });
    expect(await redis!.get(`session:${sha256(firstToken)}`)).toBe('revoked');
    expect((await post(api, AUTH_ROUTES.logout, {}, undefined, first)).status).toBe(204);
    expect((await post(api, AUTH_ROUTES.logout, {})).status).toBe(204);
    expect(logs.join('\n')).not.toContain(firstToken);
    expect(logs.join('\n')).not.toContain(secondToken);
  });

  it('returns the same wrong-credentials response and keeps cooldown state without raw email or IP', async () => {
    const { email } = await registered('login.cooldown');
    const peer = '198.51.100.44';
    const unknown = await post(api, AUTH_ROUTES.login, { email: 'missing.user@example.test', password: PASSWORD }, peer);
    expect(unknown.status).toBe(401);
    expect(unknown.headers.get('set-cookie')).toBeNull();
    for (let attempt = 0; attempt < 3; attempt++) {
      const wrong = await post(api, AUTH_ROUTES.login, { email, password: 'incorrect test password' }, peer);
      expect(wrong.status).toBe(401);
      expect(wrong.text).toBe(unknown.text);
      expect(wrong.headers.get('set-cookie')).toBeNull();
    }
    const subject = JSON.stringify([email, peer]);
    const failures = rateLimitKey('login-failures', subject);
    expect(await redis!.get(failures)).toBe('3');
    expect(await redis!.ttl(failures)).toBeGreaterThan(0);
    // Exercise atomic escalation directly rather than racing the first, one-second HTTP cooldown.
    const backoff = main!.get(RedisLoginBackoff);
    await Promise.all(Array.from({ length: 6 }, () => backoff.failed(subject)));
    expect(await redis!.get(failures)).toBe('9');
    expect(await backoff.remaining(subject)).toBeGreaterThan(30);
    const throttled = await post(api, AUTH_ROUTES.login, { email, password: PASSWORD }, peer);
    expect(throttled.status).toBe(429);
    expect(Number(throttled.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(throttled.headers.get('set-cookie')).toBeNull();
    const keys = await redis!.keys('ratelimit:login-*');
    expect(keys.join(' ')).not.toContain(email);
    expect(keys.join(' ')).not.toContain(peer);
    expect((await post(apiWithoutRedis, AUTH_ROUTES.login, { email, password: PASSWORD })).status).toBe(503);
  });
});
