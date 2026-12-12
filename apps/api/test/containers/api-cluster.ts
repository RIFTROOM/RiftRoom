import 'reflect-metadata';
import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AUTH_ROUTES, REALTIME_PATH, type RealtimeAck } from '@riftroom/contracts';
import { Redis } from 'ioredis';
import { io, type Socket } from 'socket.io-client';
import { expect } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AUTH_MAIL_POLICY } from '../../src/modules/auth/infrastructure/mail/auth-mail-outbox.js';
import { createPrismaClient, type PrismaClient } from '../../src/platform/database/prisma-client.js';
import { DATABASE_ENV } from '../../src/platform/database/prisma.service.js';
import { MAIL_ENV } from '../../src/platform/mail/mail-transport.js';
import { createApiLogger } from '../../src/platform/observability/logger.js';
import type { RealtimeLimits } from '../../src/platform/realtime/realtime-limits.js';
import { REDIS_ENV } from '../../src/platform/redis/redis.service.js';
import { startMailpit, startPostgres, startRedis, type TestMailpit, type TestPostgres, type TestRedis } from './preset.js';

/*
 * Several real API instances (AppModule.forRoot with RIFTROOM_AUTH_HTTP=enabled, so also /ws) on ONE clean PostgreSQL
 * 18, Redis 8 and Mailpit from the Testcontainers preset (Stage 7: ARCHITECTURE §9.4 — integration tests on two
 * instances with a shared Redis). Synthetic accounts only; tokens and cookies go into `secrets`, which the tests check
 * never reach a log line.
 */
export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'довгий пароль реалтайму 2026';
const LINK = (page: string) => new RegExp(`${ORIGIN.replaceAll('.', '\\.')}${page}#token=([A-Za-z0-9_-]{43})`);

export interface ApiInstance {
  readonly url: string;
  readonly app: INestApplication;
}

export interface Cluster {
  readonly apis: readonly ApiInstance[];
  readonly sql: PrismaClient;
  /** Secret: holds the random password. For another process of the same database (the music import). */
  readonly databaseUrl: string;
  readonly redis: Redis;
  readonly logs: readonly string[];
  readonly secrets: readonly string[];
  request(base: string, method: 'GET' | 'POST', path: string, options?: { body?: unknown; cookie?: string }): Promise<{ status: number; text: string; headers: Headers }>;
  account(name: string, options?: { verified?: boolean }): Promise<{ email: string; userId: string }>;
  signIn(email: string, password?: string, base?: string): Promise<{ cookie: string; token: string; sessionId: string }>;
  mailLink(email: string, page: '/verify-email' | '/reset-password', count: number): Promise<string>;
  stop(): Promise<void>;
}

/** A provider replaced in every instance (Nest token → value): shorter timers, a test audience. */
export type ProviderOverride = readonly [token: string | symbol, value: unknown];

export async function startCluster({
  instances = 2,
  limits,
  overrides = [],
}: { instances?: number; limits?: Partial<RealtimeLimits>; overrides?: readonly ProviderOverride[] } = {}): Promise<Cluster> {
  let database: TestPostgres | undefined;
  let redisServer: TestRedis | undefined;
  let mailpit: TestMailpit | undefined;
  let sql: PrismaClient | undefined;
  let redis: Redis | undefined;
  const apps: INestApplication[] = [];
  const logs: string[] = [];
  const secrets: string[] = [];

  const stop = async () => {
    try {
      await Promise.allSettled(apps.map((app) => app.close()));
      if (mailpit) await fetch(`${mailpit.apiUrl}/api/v1/messages`, { method: 'DELETE' }).catch(() => undefined);
      redis?.disconnect();
      await sql?.$disconnect();
    } finally {
      await Promise.all([database?.stop(), redisServer?.stop(), mailpit?.stop()]);
    }
  };

  try {
    [database, redisServer, mailpit] = await Promise.all([startPostgres(), startRedis(), startMailpit()]);
    sql = createPrismaClient({ connectionString: database.url });
    redis = new Redis(redisServer.url, { lazyConnect: true });
    await redis.connect();
    const apis: ApiInstance[] = [];
    for (let i = 0; i < instances; i += 1) {
      const logger = createApiLogger({ write: (line: string) => void logs.push(line) });
      let builder = Test.createTestingModule({
        imports: [AppModule.forRoot({ logger, authHttp: true, allowedOrigins: [ORIGIN], ...(limits ? { realtimeLimits: limits } : {}) })],
      });
      for (const [token, value] of overrides) builder = builder.overrideProvider(token).useValue(value);
      const moduleRef = await builder
        .overrideProvider(DATABASE_ENV)
        .useValue({ DATABASE_URL: database.url })
        .overrideProvider(REDIS_ENV)
        .useValue({ REDIS_URL: redisServer.url })
        .overrideProvider(MAIL_ENV)
        .useValue({ RIFTROOM_SMTP_URL: mailpit.smtpUrl, RIFTROOM_MAIL_FROM: 'RiftRoom <no-reply@riftroom.test>', RIFTROOM_PUBLIC_WEB_ORIGIN: ORIGIN })
        .overrideProvider(AUTH_MAIL_POLICY)
        .useValue({ retryDelaysMs: [100], maxPending: 50, drainTimeoutMs: 1_000 })
        .compile();
      const app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger, allowedOrigins: [ORIGIN] });
      (app as NestExpressApplication).set('trust proxy', 'loopback');
      await app.listen(0, '127.0.0.1');
      apps.push(app);
      const url = await app.getUrl();
      const deadline = Date.now() + 15_000;
      while ((await fetch(`${url}/api/health/ready`)).status !== 200) {
        if (Date.now() > deadline) throw new Error('the API did not become ready within 15 s');
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      apis.push({ url, app });
    }

    let client = 0;
    const request: Cluster['request'] = async (base, method, path, options = {}) => {
      client += 1;
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'x-forwarded-for': `10.7.${Math.floor(client / 250)}.${(client % 250) + 1}`,
          'sec-fetch-site': 'same-origin',
          ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
          ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
        },
        ...(method === 'POST' ? { body: JSON.stringify(options.body ?? {}) } : {}),
      });
      return { status: response.status, text: await response.text(), headers: response.headers };
    };

    const mailLink: Cluster['mailLink'] = async (email, page, count) => {
      type Summary = { ID: string; Created: string; To: { Address: string }[]; Snippet?: string };
      let mails: Summary[] = [];
      const linked: string[] = [];
      await expect
        .poll(
          async () => {
            const { messages } = (await (await fetch(`${mailpit!.apiUrl}/api/v1/messages?limit=500`)).json()) as { messages: Summary[] };
            mails = messages.filter(({ To }) => To.some(({ Address }) => Address === email));
            linked.length = 0;
            for (const { ID } of mails.toSorted((a, b) => Date.parse(b.Created) - Date.parse(a.Created))) {
              const { Text } = (await (await fetch(`${mailpit!.apiUrl}/api/v1/message/${ID}`)).json()) as { Text: string };
              const token = LINK(page).exec(Text)?.[1];
              if (token) linked.push(token);
            }
            return linked.length;
          },
          { timeout: 20_000, interval: 150 },
        )
        .toBeGreaterThanOrEqual(count);
      const token = linked[0]!;
      secrets.push(token);
      return token;
    };

    const account: Cluster['account'] = async (name, { verified = true } = {}) => {
      const email = `${name}@example.test`;
      expect((await request(apis[0]!.url, 'POST', AUTH_ROUTES.register, { body: { email, handle: name.replaceAll(/[.-]/g, '_'), password: PASSWORD } })).status).toBe(202);
      if (verified) {
        const token = await mailLink(email, '/verify-email', 1);
        expect((await request(apis[0]!.url, 'POST', AUTH_ROUTES.verifyEmail, { body: { token } })).status).toBe(200);
      }
      const [row] = await sql!.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM users.users WHERE email = ${email}`;
      return { email, userId: row!.id };
    };

    const signIn: Cluster['signIn'] = async (email, password = PASSWORD, base = apis[0]!.url) => {
      const answer = await request(base, 'POST', AUTH_ROUTES.login, { body: { email, password } });
      expect(answer.status).toBe(200);
      const cookie = answer.headers.get('set-cookie')!.split(';')[0]!;
      const token = cookie.slice(cookie.indexOf('=') + 1);
      secrets.push(token);
      const [row] = await sql!.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM auth.sessions WHERE token_hash = ${sha256(token)}`;
      return { cookie, token, sessionId: row!.id };
    };

    return { apis, sql, databaseUrl: database.url, redis, logs, secrets, request, account, signIn, mailLink, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

export const sha256 = (token: string) => createHash('sha256').update(token, 'ascii').digest('hex');

/** A connected test socket and what it has seen. */
export interface TestSocket {
  readonly socket: Socket;
  readonly events: { name: string; payload: unknown }[];
  /** Resolves with the reason once the socket is disconnected. */
  readonly disconnected: Promise<string>;
  command<T>(name: string, payload?: unknown): Promise<RealtimeAck<T>>;
  close(): void;
}

export type ConnectResult = { ok: true; client: TestSocket } | { ok: false; message: string; code: string | undefined };

/** Opens one Socket.IO connection like a browser tab would: `/ws`, websocket only, the cookie and an Origin. No retries. */
export function connect(base: string, { cookie, origin = ORIGIN }: { cookie?: string; origin?: string | null } = {}): Promise<ConnectResult> {
  const socket = io(base, {
    path: REALTIME_PATH,
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    timeout: 5_000,
    extraHeaders: { ...(cookie ? { cookie } : {}), ...(origin === null ? {} : { origin }) },
  });
  const events: TestSocket['events'] = [];
  socket.onAny((name: string, payload: unknown) => events.push({ name, payload }));
  return new Promise((resolve) => {
    socket.once('connect', () => {
      const disconnected = new Promise<string>((done) => socket.once('disconnect', (reason) => done(reason)));
      resolve({
        ok: true,
        client: {
          socket,
          events,
          disconnected,
          command: <T>(name: string, payload: unknown = {}) => socket.timeout(5_000).emitWithAck(name, payload) as Promise<RealtimeAck<T>>,
          close: () => void socket.disconnect(),
        },
      });
    });
    socket.once('connect_error', (error: Error & { data?: { code?: string } }) => {
      socket.disconnect();
      resolve({ ok: false, message: error.message, code: error.data?.code });
    });
  });
}

/** Connects and expects success. */
export async function connected(base: string, cookie: string): Promise<TestSocket> {
  const result = await connect(base, { cookie });
  if (!result.ok) throw new Error(`expected the socket to connect, got ${result.code ?? result.message}`);
  return result.client;
}

/** Resolves true if `promise` settles within `ms`. */
export async function settlesWithin(promise: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), ms)));
  try {
    return await Promise.race([promise.then(() => true), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
