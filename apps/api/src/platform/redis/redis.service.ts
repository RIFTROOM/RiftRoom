import { Inject, Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { loadRedisConfig } from '../config/redis-config.js';
import { createRedisClient, createRedisPubSubClients, REDIS_DISCONNECT_TIMEOUT_MS, type RedisClient, type RedisPubSubClients } from './redis-client.js';

/** The environment RedisModule reads REDIS_URL from (`process.env`; replaced in tests). */
export const REDIS_ENV = Symbol('REDIS_ENV');
export type RedisEnv = Readonly<Record<string, string | undefined>>;

/** Longest TTL a key written through `setWithTtl` may get: 30 days. */
export const MAX_KEY_TTL_SECONDS = 30 * 24 * 60 * 60;

/** A TTL that is not a whole number of seconds in 1…MAX_KEY_TTL_SECONDS. Carries no key or value. */
export class RedisTtlError extends Error {
  override readonly name = 'RedisTtlError';

  constructor() {
    super(`Redis key TTL must be an integer number of seconds from 1 to ${MAX_KEY_TTL_SECONDS}`);
  }
}

/** A MULTI / EXEC transaction was discarded or one of its commands failed. Carries no key or value. */
export class RedisTransactionError extends Error {
  override readonly name = 'RedisTransactionError';

  constructor() {
    super('The Redis transaction was not executed completely');
  }
}

function assertTtl(ttlSeconds: number): void {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > MAX_KEY_TTL_SECONDS) throw new RedisTtlError();
}

/** How long shutdown waits for a graceful QUIT. */
const QUIT_TIMEOUT_MS = 1_000;
/** How long shutdown waits for the socket to close: the client destroys it after REDIS_DISCONNECT_TIMEOUT_MS. */
const END_TIMEOUT_MS = REDIS_DISCONNECT_TIMEOUT_MS + 500;

/**
 * The one Redis client of the Nest application (ARCHITECTURE §5.4: `platform/redis`), with the bounded,
 * no-backlog policy of REDIS_CLIENT_OPTIONS. Available only where RedisModule is imported — platform/redis
 * and modules/<module>/infrastructure (rule B7).
 *
 * - Construction validates REDIS_URL: a missing or invalid value fails the activation with ApiConfigError,
 *   which names the key but never the value. No connection is opened in the constructor.
 * - The connection is opened when the application has started (onApplicationBootstrap) and does not
 *   block the start: an unreachable Redis makes readiness report `down`, and the client keeps
 *   reconnecting with capped backoff until Redis is back.
 * - On shutdown (after Nest has stopped the HTTP server) the client sends QUIT, bounded by a timeout,
 *   and is then disconnected for good — no reconnection after `app.close()`. Shutdown never waits for
 *   Redis longer than QUIT_TIMEOUT_MS + END_TIMEOUT_MS, even when Redis is unreachable or frozen.
 *
 * TTL rule (ARCHITECTURE §9.2): Redis runs with `maxmemory-policy noeviction`, so nothing is ever evicted.
 * Every cache key therefore must expire: write cache entries with `setWithTtl`, `setWithTtlIfAbsent` or
 * `setManyWithTtl`, never with a bare SET.
 */
@Injectable()
export class RedisService implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly client: RedisClient;
  private readonly config: ReturnType<typeof loadRedisConfig>;
  private readonly pubSubs = new Set<RedisPubSubClients>();

  constructor(@Inject(REDIS_ENV) env: RedisEnv) {
    this.config = loadRedisConfig(env);
    this.client = createRedisClient(this.config);
  }

  /**
   * A publisher and a subscriber for pub/sub (the Socket.IO Redis adapter, Stage 7.1) — two extra connections to the
   * same Redis, opened now without blocking (like the main client) and closed by this service on shutdown together with
   * the main client, within the same bounds.
   */
  createPubSub(): RedisPubSubClients {
    const pair = createRedisPubSubClients(this.config);
    this.pubSubs.add(pair);
    pair.publisher.connect().catch(() => undefined);
    pair.subscriber.connect().catch(() => undefined);
    return pair;
  }

  onApplicationBootstrap(): void {
    // Not awaited: an unreachable Redis must not keep the API from starting. A failed first attempt is
    // retried by the client's retryStrategy; the rejection itself carries the address, so it is dropped.
    this.client.connect().catch(() => undefined);
  }

  /** SET with a mandatory expiry (`EX`), in one atomic command: the key can never exist without a TTL. */
  async setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void> {
    assertTtl(ttlSeconds);
    await this.client.set(key, value, 'EX', ttlSeconds);
  }

  /** SET … EX … NX: writes only if the key does not exist. Resolves to whether it was written. */
  async setWithTtlIfAbsent(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    assertTtl(ttlSeconds);
    return (await this.client.set(key, value, 'EX', ttlSeconds, 'NX')) === 'OK';
  }

  /**
   * Several SET … EX in one MULTI / EXEC transaction: all keys are written or — if the transaction cannot be
   * executed — none, and the promise rejects. (Redis does not roll back a transaction whose single command
   * fails at run time; a plain SET with a valid TTL does not fail that way.)
   */
  async setManyWithTtl(entries: readonly (readonly [key: string, value: string])[], ttlSeconds: number): Promise<void> {
    assertTtl(ttlSeconds);
    if (entries.length === 0) return;
    const transaction = this.client.multi();
    for (const [key, value] of entries) transaction.set(key, value, 'EX', ttlSeconds);
    const results = await transaction.exec();
    if (results === null || results.some(([error]) => error !== null)) throw new RedisTransactionError();
  }

  /**
   * A counter in a fixed window: INCR, then EXPIRE … NX and TTL, in one MULTI / EXEC transaction. The first hit
   * creates the key with the window as its TTL; later hits only count, so the window is not extended. The key can
   * never exist without a TTL. Resolves to the count after this hit and the seconds left in the window (≥ 1).
   */
  async incrementWithTtl(key: string, windowSeconds: number): Promise<{ count: number; ttlSeconds: number }> {
    assertTtl(windowSeconds);
    const results = await this.client.multi().incr(key).expire(key, windowSeconds, 'NX').ttl(key).exec();
    if (results === null || results.some(([error]) => error !== null)) throw new RedisTransactionError();
    const [[, count], , [, ttl]] = results as [[null, number], [null, number], [null, number]];
    return { count, ttlSeconds: Math.max(1, ttl) };
  }

  async onApplicationShutdown(): Promise<void> {
    const clients = [this.client, ...[...this.pubSubs].flatMap(({ publisher, subscriber }) => [publisher, subscriber])];
    this.pubSubs.clear();
    await Promise.all(clients.map((client) => closeClient(client)));
  }
}

/** QUIT within QUIT_TIMEOUT_MS, then disconnect for good within END_TIMEOUT_MS — never longer, Redis up or not. */
async function closeClient(client: RedisClient): Promise<void> {
  if (client.status === 'ready') {
    // QUIT failing (the connection broke meanwhile) is fine: disconnect below closes it anyway.
    await withDeadline(
      client.quit().then(
        () => undefined,
        () => undefined,
      ),
      QUIT_TIMEOUT_MS,
    );
  }
  if (client.status === 'end') return;
  // Drop the connection and stop any pending reconnection, so the process can exit. Closing a socket
  // that is still connecting finishes asynchronously: wait for `end`, within the same bound.
  const ended = new Promise<void>((resolve) => client.once('end', () => resolve()));
  client.disconnect();
  await withDeadline(ended, END_TIMEOUT_MS);
}

/** Waits for `promise`, but no longer than `ms`. */
async function withDeadline(promise: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([promise, new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)))]);
  } finally {
    clearTimeout(timer);
  }
}
