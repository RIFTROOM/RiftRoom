import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REDIS_READINESS_PROBE, type ReadinessProbe } from '../../src/platform/health/readiness.js';
import { RedisModule } from '../../src/platform/redis/redis.module.js';
import { REDIS_ENV, RedisService } from '../../src/platform/redis/redis.service.js';
import { startRedis, type TestRedis } from './preset.js';

/*
 * The Redis preset (ROADMAP §4, Stage 5: Testcontainers for PostgreSQL and Redis): a clean Redis with the
 * development configuration, and the Nest-managed RedisService against it (the session cache of `auth` builds on
 * it, Stage 6.2). REDIS_URL of the environment is never used.
 */
/** Stands in for module infrastructure that activates Redis (B7). */
@Module({ imports: [RedisModule] })
class ActivatesRedis {}

let server: TestRedis | undefined;
let moduleRef: TestingModule | undefined;
let observer: Redis | undefined;

beforeAll(async () => {
  server = await startRedis();
  moduleRef = await Test.createTestingModule({ imports: [ActivatesRedis] })
    .overrideProvider(REDIS_ENV)
    .useValue({ REDIS_URL: server.url })
    .compile();
  await moduleRef.init();
  observer = new Redis(server.url, { connectionName: 'riftroom-test-observer', lazyConnect: true });
});

afterAll(async () => {
  try {
    await moduleRef?.close();
  } finally {
    try {
      observer?.disconnect();
    } finally {
      await server?.stop();
    }
  }
});

describe('Testcontainers preset — Redis', () => {
  it('starts empty, with AOF and noeviction as in compose.dev.yml', async () => {
    expect(await observer!.dbsize()).toBe(0);
    expect(await observer!.config('GET', 'maxmemory-policy')).toEqual(['maxmemory-policy', 'noeviction']);
    expect(await observer!.config('GET', 'appendonly')).toEqual(['appendonly', 'yes']);
  });

  it('serves the Nest-managed client: PING, the readiness probe answers, keys only with a TTL', async () => {
    const redis = moduleRef!.get(RedisService);
    await expect.poll(() => redis.client.status, { timeout: 10_000 }).toBe('ready');
    expect(await redis.client.ping()).toBe('PONG');
    await expect(moduleRef!.get<ReadinessProbe>(REDIS_READINESS_PROBE, { strict: false }).check()).resolves.toBeUndefined();

    const key = `riftroom_test:${randomUUID()}`;
    await redis.setWithTtl(key, 'value', 60);
    expect(await observer!.get(key)).toBe('value');
    const ttl = await observer!.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
  });

  it('setWithTtlIfAbsent writes only a missing key, always with a TTL', async () => {
    const redis = moduleRef!.get(RedisService);
    const key = `riftroom_test:${randomUUID()}`;
    expect(await redis.setWithTtlIfAbsent(key, 'first', 60)).toBe(true);
    expect(await redis.setWithTtlIfAbsent(key, 'second', 60)).toBe(false);
    expect(await observer!.get(key)).toBe('first');
    expect(await observer!.ttl(key)).toBeGreaterThan(0);
  });

  it('setManyWithTtl writes every key in one transaction, each with a TTL, replacing what was there', async () => {
    const redis = moduleRef!.get(RedisService);
    const keys = [`riftroom_test:${randomUUID()}`, `riftroom_test:${randomUUID()}`];
    await redis.setWithTtl(keys[0]!, 'old', 600);
    await redis.setManyWithTtl(
      keys.map((key) => [key, 'new'] as const),
      30,
    );
    for (const key of keys) {
      expect(await observer!.get(key)).toBe('new');
      const ttl = await observer!.ttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(30);
    }
    await expect(redis.setManyWithTtl([], 30)).resolves.toBeUndefined();
  });
});
