import { Redis, type RedisOptions } from 'ioredis';
import type { RedisConfig } from '../config/redis-config.js';

export type { Redis as RedisClient } from 'ioredis';

/** A closing socket the server does not acknowledge (a frozen Redis) is destroyed after this long. */
export const REDIS_DISCONNECT_TIMEOUT_MS = 1_000;

/** Upper bound of the pause between two reconnection attempts. */
export const REDIS_MAX_RECONNECT_DELAY_MS = 2_000;

/**
 * Connection policy of every Redis client of the API (ARCHITECTURE §5.4, §9.2). Bounded and fail-fast:
 *
 * - `lazyConnect` — creating a client opens nothing; RedisService connects it when the application
 *   starts, so a module that only imports RedisModule in a test does not reach the network.
 * - `enableOfflineQueue: false` — while the connection is down a command is rejected at once instead of
 *   being queued in memory until Redis returns: no growing backlog, no burst of stale writes on recovery.
 * - `maxRetriesPerRequest: 0` and `autoResendUnfulfilledCommands: false` — a command in flight when the
 *   connection breaks is rejected, never retried or re-sent after reconnecting.
 * - `connectTimeout` / `commandTimeout` / `disconnectTimeout` — a connection attempt, every command and
 *   closing the socket have a deadline, so an unreachable or frozen server can hang neither a request
 *   nor the shutdown.
 * - `retryStrategy` — reconnection itself never gives up (Redis may come back), with exponential backoff
 *   capped at REDIS_MAX_RECONNECT_DELAY_MS.
 * - `maintNotifications: 'disabled'` — no Redis-Enterprise-only handshake: the same behaviour on Redis and
 *   on Valkey (A-5 open).
 */
export const REDIS_CLIENT_OPTIONS = Object.freeze({
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 0,
  autoResendUnfulfilledCommands: false,
  connectTimeout: 2_000,
  commandTimeout: 1_000,
  disconnectTimeout: REDIS_DISCONNECT_TIMEOUT_MS,
  retryStrategy: (attempt: number) => Math.min(100 * 2 ** (attempt - 1), REDIS_MAX_RECONNECT_DELAY_MS),
  maintNotifications: 'disabled',
  connectionName: 'riftroom-api',
} satisfies RedisOptions);

/**
 * The one place that builds an ioredis client (rule B7). The client is created but not connected; its
 * owner connects it and must close it (RedisService does both).
 *
 * An `error` listener is always attached: without one ioredis prints every connection error to stderr
 * with its stack, and those messages carry the host and port. Connection state is reported by readiness
 * (`GET /api/health/ready`) instead.
 */
export function createRedisClient({ url }: RedisConfig): Redis {
  const client = new Redis(url, { ...REDIS_CLIENT_OPTIONS });
  client.on('error', () => undefined);
  return client;
}

/** The two extra connections of a pub/sub user (the Socket.IO Redis adapter, Stage 7.1). */
export interface RedisPubSubClients {
  /** Publishes; the same bounded, no-backlog policy as every other client. */
  readonly publisher: Redis;
  /**
   * Subscribes. The one exception to `enableOfflineQueue: false` and `maxRetriesPerRequest: 0`: a SUBSCRIBE issued
   * while the connection is opening or re-opening waits for it instead of failing (a failed SUBSCRIBE would never be
   * repeated — `autoResubscribe` restores only confirmed subscriptions), and ioredis re-subscribes after a
   * reconnection. Only subscription commands are ever sent on it, so the queue cannot grow beyond the subscriptions.
   */
  readonly subscriber: Redis;
}

/**
 * Builds the publisher and subscriber of a pub/sub user, not connected (their owner connects and closes them —
 * RedisService.createPubSub). The error listener policy of createRedisClient applies to both.
 */
export function createRedisPubSubClients({ url }: RedisConfig): RedisPubSubClients {
  const publisher = new Redis(url, { ...REDIS_CLIENT_OPTIONS, connectionName: 'riftroom-api-pub' });
  const subscriber = new Redis(url, { ...REDIS_CLIENT_OPTIONS, enableOfflineQueue: true, maxRetriesPerRequest: null, autoResubscribe: true, connectionName: 'riftroom-api-sub' });
  publisher.on('error', () => undefined);
  subscriber.on('error', () => undefined);
  return { publisher, subscriber };
}
