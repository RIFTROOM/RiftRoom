import 'reflect-metadata';
import { Inject, Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiConfigError } from '../src/platform/config/api-config.js';
import { REDIS_CLIENT_OPTIONS, REDIS_MAX_RECONNECT_DELAY_MS } from '../src/platform/redis/redis-client.js';
import { RedisModule } from '../src/platform/redis/redis.module.js';
import { MAX_KEY_TTL_SECONDS, REDIS_ENV, RedisService, RedisTtlError } from '../src/platform/redis/redis.service.js';

const SECRET = 'REDIS-PASSWORD-MARKER-91d0';
// Nothing listens on port 1 of the loopback interface: every connection attempt fails at once.
const UNREACHABLE_ENV = { REDIS_URL: `redis://:${SECRET}@127.0.0.1:1/0` };

@Injectable()
class FirstCache {
  constructor(@Inject(RedisService) readonly redis: RedisService) {}
}
@Injectable()
class SecondCache {
  constructor(@Inject(RedisService) readonly redis: RedisService) {}
}
@Module({ imports: [RedisModule], providers: [FirstCache], exports: [FirstCache] })
class FirstCacheModule {}
@Module({ imports: [RedisModule], providers: [SecondCache], exports: [SecondCache] })
class SecondCacheModule {}
@Module({ imports: [FirstCacheModule, SecondCacheModule] })
class TwoConsumersModule {}

function compile(env: Record<string, string | undefined>) {
  return Test.createTestingModule({ imports: [TwoConsumersModule] }).overrideProvider(REDIS_ENV).useValue(env).compile();
}

/** Everything an error could leak through: its text, stack, cause chain and own enumerable fields. */
function errorText(error: unknown): string {
  const parts: string[] = [];
  for (let current: unknown = error, depth = 0; current !== undefined && current !== null && depth < 5; depth += 1) {
    if (current instanceof Error) {
      parts.push(String(current), current.stack ?? '', JSON.stringify(current));
      current = current.cause;
    } else {
      parts.push(String(current));
      current = undefined;
    }
  }
  return parts.join('\n');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Redis connection policy', () => {
  it('is bounded and keeps no backlog', () => {
    expect(REDIS_CLIENT_OPTIONS).toMatchObject({
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      autoResendUnfulfilledCommands: false,
      connectTimeout: 2_000,
      commandTimeout: 1_000,
      disconnectTimeout: 1_000,
      maintNotifications: 'disabled',
    });
    expect(Object.isFrozen(REDIS_CLIENT_OPTIONS)).toBe(true);
  });

  it('reconnects for ever, with exponential backoff capped at 2 s', () => {
    const delays = [1, 2, 3, 4, 5, 6, 50, 10_000].map((attempt) => REDIS_CLIENT_OPTIONS.retryStrategy(attempt));
    expect(delays).toEqual([100, 200, 400, 800, 1_600, 2_000, 2_000, 2_000]);
    expect(Math.max(...delays)).toBe(REDIS_MAX_RECONNECT_DELAY_MS);
  });
});

describe('RedisModule (Nest DI)', () => {
  it('gives every importing module the same RedisService and client, and connects nothing before start', async () => {
    const moduleRef = await compile(UNREACHABLE_ENV);
    try {
      const first = moduleRef.get(FirstCache).redis;
      expect(first).toBeInstanceOf(RedisService);
      expect(moduleRef.get(SecondCache).redis).toBe(first);
      expect(first.client.status).toBe('wait');
    } finally {
      await moduleRef.close();
    }
  });

  it.each([
    ['unset', {}],
    ['not a Redis URL', { REDIS_URL: `postgresql://riftroom:${SECRET}@127.0.0.1/riftroom` }],
  ])('with REDIS_URL %s the activation fails with ApiConfigError, without the value', async (_case, env) => {
    const error = await compile(env).then(
      () => undefined,
      (rejection: unknown) => rejection,
    );
    expect(error).toBeInstanceOf(ApiConfigError);
    expect((error as ApiConfigError).problems).toEqual([{ key: 'REDIS_URL', requirement: 'must be a redis:// or rediss:// connection URL' }]);
    expect(errorText(error)).not.toContain(SECRET);
  });
});

describe('RedisService against an unreachable Redis', () => {
  it('starts anyway, rejects commands at once instead of queueing them, prints nothing, and closes for good', async () => {
    const stderr = vi.spyOn(console, 'error');
    const moduleRef = await compile(UNREACHABLE_ENV);
    const redis = moduleRef.get(FirstCache).redis;
    await moduleRef.init();

    // The first attempt has failed; the client is reconnecting in the background.
    await vi.waitFor(() => expect(['reconnecting', 'connecting', 'close']).toContain(redis.client.status));

    const started = performance.now();
    const failures = await Promise.all(
      Array.from({ length: 20 }, (_, index) => redis.client.set(`riftroom:test:${index}`, 'value', 'EX', 60).then(() => undefined, (error: unknown) => error)),
    );
    expect(performance.now() - started).toBeLessThan(200);
    for (const failure of failures) {
      expect(failure).toBeInstanceOf(Error);
      expect(errorText(failure)).not.toContain(SECRET);
    }
    // Nothing waits for Redis to come back.
    expect((redis.client as unknown as { offlineQueue: { length: number } }).offlineQueue.length).toBe(0);

    const closing = performance.now();
    await moduleRef.close();
    expect(performance.now() - closing).toBeLessThan(500);
    expect(redis.client.status).toBe('end');
    // No reconnection after shutdown.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(redis.client.status).toBe('end');
    for (const [message] of stderr.mock.calls) expect(String(message)).not.toMatch(/ioredis|ECONNREFUSED|127\.0\.0\.1/);
  });

  it.each([0, -1, 1.5, Number.NaN, MAX_KEY_TTL_SECONDS + 1])('setWithTtl refuses TTL %s before sending anything', async (ttl) => {
    const moduleRef = await compile(UNREACHABLE_ENV);
    const redis = moduleRef.get(FirstCache).redis;
    const send = vi.spyOn(redis.client, 'set');
    try {
      await expect(redis.setWithTtl('riftroom:test:key', 'value', ttl)).rejects.toBeInstanceOf(RedisTtlError);
      expect(send).not.toHaveBeenCalled();
    } finally {
      await moduleRef.close();
    }
  });

  it('setWithTtl writes the key and its expiry in one SET … EX command', async () => {
    const moduleRef = await compile(UNREACHABLE_ENV);
    const redis = moduleRef.get(FirstCache).redis;
    const send = vi.spyOn(redis.client, 'set').mockResolvedValue('OK');
    try {
      await redis.setWithTtl('riftroom:test:key', 'value', 30);
      expect(send).toHaveBeenCalledExactlyOnceWith('riftroom:test:key', 'value', 'EX', 30);
    } finally {
      await moduleRef.close();
    }
  });
});
