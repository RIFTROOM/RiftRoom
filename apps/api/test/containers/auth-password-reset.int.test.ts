import 'reflect-metadata';
import { createHash, randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash as argon2Hash, type Algorithm } from '@node-rs/argon2';
import { AUTH_ROUTES } from '@riftroom/contracts';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PASSWORD_RESET_TOKEN_TTL_MS } from '../../src/modules/auth/domain/email-token.js';
import { AUTH_MAIL_POLICY, AuthMailOutbox } from '../../src/modules/auth/infrastructure/mail/auth-mail-outbox.js';
import { createPrismaClient, type PrismaClient } from '../../src/platform/database/prisma-client.js';
import { DATABASE_ENV } from '../../src/platform/database/prisma.service.js';
import { MAIL_ENV } from '../../src/platform/mail/mail-transport.js';
import { createApiLogger } from '../../src/platform/observability/logger.js';
import { REDIS_ENV } from '../../src/platform/redis/redis.service.js';
import { startMailpit, startPostgres, startRedis, type TestMailpit, type TestPostgres, type TestRedis } from './preset.js';

/*
 * Password reset (Stage 6.5, AUTH-5) end to end: the real API (AppModule.forRoot with RIFTROOM_AUTH_HTTP=enabled) on a
 * clean PostgreSQL 18, Redis 8 and Mailpit — synthetic addresses only, real SMTP delivery to the local catcher.
 *
 * APIs: `api` (everything works); `apiWithoutSessionCache` — its Redis user may only touch rate-limit keys (a Redis ACL),
 * so limits work but writing session revocation marks fails, mid-transaction; `apiWithoutRedis` — Redis is a closed port.
 * Races are made deterministic by holding the account's credential row in a test transaction, letting the requests
 * queue behind it (confirmed in pg_stat_activity) and releasing it.
 */
const PASSWORD = 'старий довгий пароль 2026';
const NEW_PASSWORD = 'новий довгий пароль 2026';
const ORIGIN = 'http://localhost:5173';
const FROM = 'RiftRoom <no-reply@riftroom.test>';
const RESET_SUBJECT = 'RiftRoom: відновлення пароля';
const CHANGED_SUBJECT = 'RiftRoom: пароль змінено';
const VERIFY_SUBJECT = 'RiftRoom: підтвердьте адресу електронної пошти';
const RESET_LINK = new RegExp(`${ORIGIN.replaceAll('.', '\\.')}/reset-password#token=([A-Za-z0-9_-]{43})`);
const VERIFY_LINK = new RegExp(`${ORIGIN.replaceAll('.', '\\.')}/verify-email#token=([A-Za-z0-9_-]{43})`);
const INVALID_RESET = { error: { code: 'INVALID_RESET_TOKEN', message: 'The link is invalid or has expired.' } };
const UNAVAILABLE = { error: { code: 'SERVICE_UNAVAILABLE', message: 'The service is temporarily unavailable.' } };

let database: TestPostgres | undefined;
let redisServer: TestRedis | undefined;
let mailpit: TestMailpit | undefined;
let sql: PrismaClient | undefined;
let redis: Redis | undefined;
const apps: INestApplication[] = [];
let api = '';
let apiWithoutSessionCache = '';
let apiWithoutRedis = '';
let main: INestApplication | undefined;
let degraded: INestApplication | undefined;
const logs: string[] = [];
const secrets: string[] = [];

async function startApi(env: { redisUrl: string; ready?: boolean }): Promise<{ app: INestApplication; url: string }> {
  const logger = createApiLogger({ write: (line: string) => void logs.push(line) });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot({ logger, authHttp: true })] })
    .overrideProvider(DATABASE_ENV)
    .useValue({ DATABASE_URL: database!.url })
    .overrideProvider(REDIS_ENV)
    .useValue({ REDIS_URL: env.redisUrl })
    .overrideProvider(MAIL_ENV)
    .useValue({ RIFTROOM_SMTP_URL: mailpit!.smtpUrl, RIFTROOM_MAIL_FROM: FROM, RIFTROOM_PUBLIC_WEB_ORIGIN: ORIGIN })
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

beforeAll(async () => {
  [database, redisServer, mailpit] = await Promise.all([startPostgres(), startRedis(), startMailpit()]);
  sql = createPrismaClient({ connectionString: database.url });
  redis = new Redis(redisServer.url, { lazyConnect: true });
  await redis.connect();
  // A Redis user limited to the rate-limit keys: PING and the limits work, a session revocation mark is refused.
  const secret = randomBytes(24).toString('hex');
  secrets.push(secret);
  await redis.call('ACL', 'SETUSER', 'limits_only', 'on', `>${secret}`, 'resetkeys', '~ratelimit:*', 'resetchannels', '+@all');
  ({ app: main, url: api } = await startApi({ redisUrl: redisServer.url }));
  ({ app: degraded, url: apiWithoutSessionCache } = await startApi({
    redisUrl: `redis://limits_only:${secret}@${redisServer.host}:${redisServer.port}`,
  }));
  ({ url: apiWithoutRedis } = await startApi({ redisUrl: 'redis://127.0.0.1:1', ready: false }));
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
async function post(base: string, path: string, body: unknown, cookie?: string) {
  client += 1;
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
      'x-forwarded-for': `10.5.${Math.floor(client / 250)}.${(client % 250) + 1}`,
      ...(cookie === undefined ? {} : { cookie }),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, text: await response.text(), headers: response.headers };
}

interface MailpitSummary {
  readonly ID: string;
  readonly Subject: string;
  readonly To: readonly { readonly Address: string }[];
}

async function mailsTo(address: string, subject: string): Promise<MailpitSummary[]> {
  const response = await fetch(`${mailpit!.apiUrl}/api/v1/messages?limit=500`);
  const { messages } = (await response.json()) as { messages: MailpitSummary[] };
  return messages.filter(({ To, Subject }) => Subject === subject && To.some(({ Address }) => Address === address));
}

/** The text of the newest mail with `subject` to `address`, once `count` such mails have arrived. */
async function newestMail(address: string, subject: string, count = 1): Promise<string> {
  await expect.poll(async () => (await mailsTo(address, subject)).length, { timeout: 15_000, interval: 100 }).toBeGreaterThanOrEqual(count);
  const [newest] = await mailsTo(address, subject);
  const message = (await (await fetch(`${mailpit!.apiUrl}/api/v1/message/${newest!.ID}`)).json()) as { Text: string; From: { Address: string } };
  expect(message.From.Address).toBe('no-reply@riftroom.test');
  return message.Text;
}

function linkToken(text: string, pattern: RegExp): string {
  const token = pattern.exec(text)?.[1];
  expect(token).toBeDefined();
  secrets.push(token!);
  return token!;
}

const sha256 = (token: string) => createHash('sha256').update(token, 'ascii').digest('hex');
/** Every mail handed to an API's outbox has been delivered (or given up): Mailpit's count is final. */
const settled = (app: INestApplication | undefined) => app!.get(AuthMailOutbox, { strict: false }).settled();

/** A registered account (unverified) with PASSWORD; its verification mail is ignored unless asked for. */
async function account(name: string): Promise<{ email: string; userId: string }> {
  const email = `${name}@example.test`;
  const answer = await post(api, AUTH_ROUTES.register, { email, handle: name.replaceAll('.', '_'), password: PASSWORD });
  expect(answer.status).toBe(202);
  const [row] = await sql!.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM users.users WHERE email = ${email}`;
  return { email, userId: row!.id };
}

/** Signs in on `base`; resolves to the HTTP status and the session token of the cookie (if any). */
async function signIn(base: string, email: string, password: string): Promise<{ status: number; token: string | null }> {
  const answer = await post(base, AUTH_ROUTES.login, { email, password });
  const cookie = answer.headers.get('set-cookie');
  const token = cookie === null ? null : cookie.split(';')[0]!.slice('__Host-rr_session='.length);
  if (token !== null) secrets.push(token);
  return { status: answer.status, token };
}

/** Asks for a reset link and reads it from the `count`-th reset mail to the address. */
async function resetLink(email: string, count = 1): Promise<string> {
  expect((await post(api, AUTH_ROUTES.forgotPassword, { email })).status).toBe(202);
  return linkToken(await newestMail(email, RESET_SUBJECT, count), RESET_LINK);
}

async function credentialOf(userId: string) {
  const [row] = await sql!.$queryRaw<{ hash: string; version: number }[]>`
    SELECT password_hash AS hash, password_version AS version FROM auth.credentials WHERE user_id = ${userId}::uuid`;
  return row!;
}

async function liveSessions(userId: string): Promise<number> {
  const [row] = await sql!.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM auth.sessions WHERE user_id = ${userId}::uuid AND revoked_at IS NULL`;
  return row!.n;
}

async function resetTokenRow(token: string) {
  const [row] = await sql!.$queryRaw<{ used: boolean; superseded: boolean; ttl_ms: number }[]>`
    SELECT used_at IS NOT NULL AS used, superseded_at IS NOT NULL AS superseded,
           (extract(epoch FROM expires_at - created_at) * 1000)::int AS ttl_ms
    FROM auth.email_tokens WHERE token_hash = ${sha256(token)} AND purpose = 'reset_password'`;
  return row;
}

describe('password reset over PostgreSQL, Redis and Mailpit', () => {
  it('forgot → a real mail with the link in the fragment → reset: 200, no cookie, new password, every session ended, a notice', async () => {
    const { email, userId } = await account('reset.flow');
    const first = await signIn(api, email, PASSWORD);
    const second = await signIn(api, email, PASSWORD);
    expect([first.status, second.status]).toEqual([200, 200]);

    const forgot = await post(api, AUTH_ROUTES.forgotPassword, { email: ' Reset.Flow@Example.TEST ' });
    expect(forgot.status).toBe(202);
    expect(JSON.parse(forgot.text)).toEqual({ status: 'accepted' });
    expect(forgot.headers.get('cache-control')).toBe('no-store');
    const mail = await newestMail(email, RESET_SUBJECT);
    const token = linkToken(mail, RESET_LINK);
    expect(mail).toContain('30 хвилин');
    expect(await resetTokenRow(token)).toEqual({ used: false, superseded: false, ttl_ms: PASSWORD_RESET_TOKEN_TTL_MS });
    expect(await sql!.$queryRaw`SELECT 1 FROM auth.email_tokens WHERE token_hash = ${token}`).toEqual([]);

    // Opening the link (GET) changes nothing.
    expect((await fetch(`${api}${AUTH_ROUTES.resetPassword}?token=${token}`)).status).toBe(404);
    const before = await credentialOf(userId);
    expect(before.version).toBe(1);

    const reset = await post(api, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD });
    expect(reset.status).toBe(200);
    expect(JSON.parse(reset.text)).toEqual({ status: 'password_reset' });
    expect(reset.headers.get('set-cookie')).toBeNull();

    const after = await credentialOf(userId);
    expect(after.version).toBe(2);
    expect(after.hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(after.hash).not.toBe(before.hash);
    expect(await resetTokenRow(token)).toMatchObject({ used: true });
    expect(await liveSessions(userId)).toBe(0);
    for (const session of [first.token!, second.token!]) expect(await redis!.get(`session:${sha256(session)}`)).toBe('revoked');
    // A revoked cookie cannot sign out "again" into anything: the session stays revoked.
    expect((await post(api, AUTH_ROUTES.logout, {}, `__Host-rr_session=${first.token}`)).status).toBe(204);

    const notice = await newestMail(email, CHANGED_SUBJECT);
    expect(notice).not.toContain('#token=');
    expect((await signIn(api, email, PASSWORD)).status).toBe(401);
    expect((await signIn(api, email, NEW_PASSWORD)).status).toBe(200);
  });

  it('neutral: the same 202, byte for byte, for an existing, an unknown and a suspended address; only the first gets mail', async () => {
    const existing = await account('neutral.known');
    const suspended = await account('neutral.suspended');
    await sql!.$executeRaw`UPDATE users.users SET status = 'suspended' WHERE id = ${suspended.userId}::uuid`;
    const answers = [
      await post(api, AUTH_ROUTES.forgotPassword, { email: existing.email }),
      await post(api, AUTH_ROUTES.forgotPassword, { email: 'neutral.nobody@example.test' }),
      await post(api, AUTH_ROUTES.forgotPassword, { email: suspended.email }),
    ];
    expect(answers.map(({ status }) => status)).toEqual([202, 202, 202]);
    expect(new Set(answers.map(({ text }) => text)).size).toBe(1);
    expect(answers.every(({ headers }) => headers.get('set-cookie') === null)).toBe(true);
    await settled(main);
    expect(await mailsTo(existing.email, RESET_SUBJECT)).toHaveLength(1);
    expect(await mailsTo('neutral.nobody@example.test', RESET_SUBJECT)).toEqual([]);
    expect(await mailsTo(suspended.email, RESET_SUBJECT)).toEqual([]);
    const [tokens] = await sql!.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM auth.email_tokens WHERE user_id = ${suspended.userId}::uuid AND purpose = 'reset_password'`;
    expect(tokens!.n).toBe(0);
  });

  it('purposes are separate: a verification link cannot reset, a reset link cannot verify, and neither supersedes the other', async () => {
    const { email } = await account('reset.purpose');
    const verification = linkToken(await newestMail(email, VERIFY_SUBJECT), VERIFY_LINK);
    const reset = await resetLink(email);

    expect(JSON.parse((await post(api, AUTH_ROUTES.resetPassword, { token: verification, password: NEW_PASSWORD })).text)).toEqual(INVALID_RESET);
    const verifyWithReset = await post(api, AUTH_ROUTES.verifyEmail, { token: reset });
    expect(verifyWithReset.status).toBe(400);
    expect(JSON.parse(verifyWithReset.text).error.code).toBe('INVALID_VERIFICATION_TOKEN');
    expect((await post(api, AUTH_ROUTES.verifyEmail, { token: verification })).status).toBe(200);
    expect((await post(api, AUTH_ROUTES.resetPassword, { token: reset, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('a reset link stops working 30 minutes after issue; a newer link supersedes the older one', async () => {
    const { email, userId } = await account('reset.expiry');
    const old = await resetLink(email);
    await sql!.$executeRaw`
      UPDATE auth.email_tokens SET created_at = created_at - interval '30 minutes', expires_at = expires_at - interval '30 minutes'
      WHERE user_id = ${userId}::uuid AND purpose = 'reset_password'`;
    expect(JSON.parse((await post(api, AUTH_ROUTES.resetPassword, { token: old, password: NEW_PASSWORD })).text)).toEqual(INVALID_RESET);
    expect(await credentialOf(userId)).toMatchObject({ version: 1 });

    const first = await resetLink(email, 2);
    const second = await resetLink(email, 3);
    expect(await resetTokenRow(first)).toMatchObject({ superseded: true });
    expect((await post(api, AUTH_ROUTES.resetPassword, { token: first, password: NEW_PASSWORD })).status).toBe(400);
    expect((await post(api, AUTH_ROUTES.resetPassword, { token: second, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('one-time: concurrent resets with one link — exactly one 200, one new password, one notice', async () => {
    const { email, userId } = await account('reset.once');
    const token = await resetLink(email);
    const answers = await Promise.all(
      Array.from({ length: 5 }, (_, i) => post(api, AUTH_ROUTES.resetPassword, { token, password: `${NEW_PASSWORD} ${i}` })),
    );
    const statuses = answers.map(({ status }) => status).toSorted();
    expect(statuses).toEqual([200, 400, 400, 400, 400]);
    expect(await credentialOf(userId)).toMatchObject({ version: 2 });
    await settled(main);
    expect(await mailsTo(email, CHANGED_SUBJECT)).toHaveLength(1);
    expect((await post(api, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD })).text).toBe(JSON.stringify(INVALID_RESET));
  });
});

/** The client of an interactive transaction. */
type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

/** Holds the account's credential row (FOR UPDATE) in a test transaction until released. */
function holdCredential(userId: string): { held: Promise<Tx>; release(): Promise<void> } {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let resolveHeld!: (tx: Tx) => void;
  const held = new Promise<Tx>((resolve) => (resolveHeld = resolve));
  const done = sql!.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM auth.credentials WHERE user_id = ${userId}::uuid FOR UPDATE`;
      resolveHeld(tx);
      await released;
    },
    { timeout: 60_000, maxWait: 5_000 },
  );
  return {
    held,
    async release() {
      release();
      await done;
    },
  };
}

/** Backends of this database waiting for a heavyweight lock (a row, a transaction): the queue behind the test's lock. */
async function lockWaiters(): Promise<number[]> {
  const rows = await sql!.$queryRaw<{ pid: number }[]>`
    SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' ORDER BY query_start`;
  return rows.map(({ pid }) => pid);
}

const untilWaiting = (count: number) => expect.poll(async () => (await lockWaiters()).length, { timeout: 20_000, interval: 20 }).toBe(count);

describe('sign-in and reset at the same time: the credential row serialises them', () => {
  it('reset first, sign-in second: the sign-in checked the old password, but no session is created (401)', async () => {
    const { email, userId } = await account('race.reset.first');
    const token = await resetLink(email);
    const lock = holdCredential(userId);
    await lock.held;

    const reset = post(api, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD });
    await untilWaiting(1);
    // The sign-in verifies the old password against the committed row, then waits for the row (FOR SHARE).
    const login = signIn(api, email, PASSWORD);
    await untilWaiting(2);
    await lock.release();

    const [resetAnswer, loginAnswer] = await Promise.all([reset, login]);
    expect(resetAnswer.status).toBe(200);
    expect(loginAnswer).toEqual({ status: 401, token: null });
    expect(await credentialOf(userId)).toMatchObject({ version: 2 });
    const [sessions] = await sql!.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM auth.sessions WHERE user_id = ${userId}::uuid`;
    expect(sessions!.n).toBe(0);
  });

  it('sign-in first, reset second: the session is created, then ended by the reset', async () => {
    const { email, userId } = await account('race.login.first');
    const token = await resetLink(email);
    const lock = holdCredential(userId);
    await lock.held;

    const login = signIn(api, email, PASSWORD);
    await untilWaiting(1);
    const reset = post(api, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD });
    await untilWaiting(2);
    await lock.release();

    const [loginAnswer, resetAnswer] = await Promise.all([login, reset]);
    expect(loginAnswer.status).toBe(200);
    expect(resetAnswer.status).toBe(200);
    expect(await liveSessions(userId)).toBe(0);
    expect(await redis!.get(`session:${sha256(loginAnswer.token!)}`)).toBe('revoked');
    expect((await signIn(api, email, PASSWORD)).status).toBe(401);
  });

  it('a rehash of an outdated hash during a reset never overwrites the new password', async () => {
    const { email, userId } = await account('race.rehash');
    // A hash with older Argon2id parameters: a successful sign-in wants to replace it.
    const outdated = await argon2Hash(PASSWORD.normalize('NFKC'), { algorithm: 2 as Algorithm, memoryCost: 8_192, timeCost: 2, parallelism: 1 });
    await sql!.$executeRaw`UPDATE auth.credentials SET password_hash = ${outdated} WHERE user_id = ${userId}::uuid`;
    const token = await resetLink(email);
    const lock = holdCredential(userId);
    await lock.held;

    const reset = post(api, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD });
    await untilWaiting(1);
    // The sign-in verifies against the outdated hash and waits with its conditional rehash (UPDATE … WHERE old hash).
    const login = signIn(api, email, PASSWORD);
    await untilWaiting(2);
    await lock.release();

    const [resetAnswer, loginAnswer] = await Promise.all([reset, login]);
    expect(resetAnswer.status).toBe(200);
    expect(loginAnswer.status).toBe(401);
    const after = await credentialOf(userId);
    expect(after.version).toBe(2);
    expect(after.hash).not.toBe(outdated);
    expect((await signIn(api, email, NEW_PASSWORD)).status).toBe(200);
    expect((await signIn(api, email, PASSWORD)).status).toBe(401);
  });
});

describe('outages: nothing partial is kept or reported, and the same link works again', () => {
  it('Redis refuses the revocation marks mid-transaction: 503, rolled back (link live, old password, sessions, no marks); retry works', async () => {
    const { email, userId } = await account('outage.redis');
    const session = await signIn(api, email, PASSWORD);
    const token = await resetLink(email);
    const before = await credentialOf(userId);

    const failed = await post(apiWithoutSessionCache, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD });
    expect(failed.status).toBe(503);
    expect(JSON.parse(failed.text)).toEqual(UNAVAILABLE);
    expect(await credentialOf(userId)).toEqual(before);
    expect(await resetTokenRow(token)).toMatchObject({ used: false, superseded: false });
    expect(await liveSessions(userId)).toBe(1);
    expect(await redis!.get(`session:${sha256(session.token!)}`)).not.toBe('revoked');
    await settled(degraded);
    expect(await mailsTo(email, CHANGED_SUBJECT)).toEqual([]);

    expect((await post(api, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD })).status).toBe(200);
    expect(await credentialOf(userId)).toMatchObject({ version: 2 });
    expect(await liveSessions(userId)).toBe(0);
    expect(await redis!.get(`session:${sha256(session.token!)}`)).toBe('revoked');
    await newestMail(email, CHANGED_SUBJECT);
  });

  it('PostgreSQL drops the connection mid-transaction: 503, rolled back; retry works', async () => {
    const { email, userId } = await account('outage.postgres');
    await signIn(api, email, PASSWORD);
    const token = await resetLink(email);
    const lock = holdCredential(userId);
    await lock.held;

    const reset = post(api, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD });
    await untilWaiting(1);
    // The reset has consumed the link inside its transaction and waits for the credential row: kill its connection.
    const [pid] = await lockWaiters();
    await sql!.$queryRaw`SELECT pg_terminate_backend(${pid}::int)`;
    const failed = await reset;
    await lock.release();

    expect(failed.status).toBe(503);
    expect(JSON.parse(failed.text)).toEqual(UNAVAILABLE);
    expect(await credentialOf(userId)).toMatchObject({ version: 1 });
    expect(await resetTokenRow(token)).toMatchObject({ used: false, superseded: false });
    expect(await liveSessions(userId)).toBe(1);

    expect((await post(api, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD })).status).toBe(200);
    expect(await credentialOf(userId)).toMatchObject({ version: 2 });
    expect(await liveSessions(userId)).toBe(0);
  });

  it('Redis down: forgot and reset are refused with 503 before anything is read or written (fail closed)', async () => {
    const { email, userId } = await account('outage.limits');
    const token = await resetLink(email);
    expect(JSON.parse((await post(apiWithoutRedis, AUTH_ROUTES.forgotPassword, { email })).text)).toEqual(UNAVAILABLE);
    expect((await post(apiWithoutRedis, AUTH_ROUTES.resetPassword, { token, password: NEW_PASSWORD })).status).toBe(503);
    expect(await resetTokenRow(token)).toMatchObject({ used: false });
    expect(await credentialOf(userId)).toMatchObject({ version: 1 });
  });

  it('rate-limit keys hold only hashes and expire', async () => {
    const keys = await redis!.keys('ratelimit:*');
    expect(keys.some((key) => key.startsWith('ratelimit:forgot:'))).toBe(true);
    expect(keys.some((key) => key.startsWith('ratelimit:reset:'))).toBe(true);
    for (const key of keys.filter((k) => /^ratelimit:(forgot|reset):/.test(k))) {
      expect(key).toMatch(/^ratelimit:(forgot|reset):(ip|email):[0-9a-f]{64}$/);
      expect(await redis!.ttl(key)).toBeGreaterThan(0);
    }
  });

  it('no log record holds an e-mail address, a password, a token, its hash or a connection URL', () => {
    const all = logs.join('\n');
    expect(all).not.toContain('example.test');
    expect(all).not.toContain(PASSWORD);
    expect(all).not.toContain(NEW_PASSWORD);
    for (const secret of secrets) {
      expect(all).not.toContain(secret);
      expect(all).not.toContain(sha256(secret));
    }
    expect(all).not.toMatch(/(postgres(ql)?|redis|smtp):\/\//);
  });
});
