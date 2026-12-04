import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ReadinessResponseSchema } from '@riftroom/contracts';
import { Redis } from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { loadRedisConfig } from '../../src/platform/config/redis-config.js';
import { DatabaseModule } from '../../src/platform/database/database.module.js';
import { createApiLogger } from '../../src/platform/observability/logger.js';
import { RedisModule } from '../../src/platform/redis/redis.module.js';
import { RedisService } from '../../src/platform/redis/redis.service.js';

/*
 * Redis (REDIS_URL) and PostgreSQL (DATABASE_URL) of the "Database (Prisma) and Redis" workflow, both
 * throw-away: the Nest-managed Redis client, the TTL rule, readiness 200 with both stores really answering,
 * and shutdown closing the Redis connection. Keys are written under a unique per-run prefix and deleted.
 */
/** Stands in for module infrastructure that activates both stores. */
@Module({ imports: [DatabaseModule, RedisModule] })
class ActivatesDatabaseAndRedis {}

const PREFIX = `riftroom_test:${randomUUID()}:`;
// Watches the server from outside the application, under its own connection name.
const observer = new Redis(loadRedisConfig(process.env).url, { connectionName: 'riftroom-test-observer', lazyConnect: true });

afterAll(async () => {
  try {
    const keys = await observer.keys(`${PREFIX}*`);
    if (keys.length > 0) await observer.del(...keys);
  } finally {
    observer.disconnect();
  }
});

async function apiClients(): Promise<number> {
  const list = await observer.client('LIST');
  return String(list)
    .split('\n')
    .filter((line) => / name=riftroom-api( |$)/.test(line)).length;
}

describe('Redis and readiness against real PostgreSQL 18 and Redis', () => {
  it('the dev Redis evicts nothing and persists with AOF — which is why every cache key needs a TTL', async () => {
    expect(await observer.config('GET', 'maxmemory-policy')).toEqual(['maxmemory-policy', 'noeviction']);
    expect(await observer.config('GET', 'appendonly')).toEqual(['appendonly', 'yes']);
  });

  it('serves readiness 200 with both stores up, writes keys only with a TTL, and closes its connection on shutdown', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, ActivatesDatabaseAndRedis] }).compile();
    const app: INestApplication = configureApp(moduleRef.createNestApplication({ logger: false }), {
      logger: createApiLogger({ write: () => undefined }),
    });
    await app.listen(0, '127.0.0.1');
    const redis = app.get(RedisService);
    try {
      // The client connects in the background after start-up.
      await expect.poll(() => redis.client.status, { timeout: 10_000 }).toBe('ready');
      expect(await redis.client.ping()).toBe('PONG');
      expect(await apiClients()).toBe(1);

      const ready = await fetch(`${await app.getUrl()}/api/health/ready`);
      expect(ready.status).toBe(200);
      expect(ready.headers.get('cache-control')).toBe('no-store');
      expect(ReadinessResponseSchema.parse(await ready.json())).toEqual({
        status: 'ready',
        service: 'riftroom-api',
        checks: { postgres: 'up', redis: 'up' },
      });

      const key = `${PREFIX}cache-entry`;
      await redis.setWithTtl(key, 'value', 60);
      expect(await observer.get(key)).toBe('value');
      const ttl = await observer.ttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(60);
    } finally {
      await app.close();
    }

    expect(redis.client.status).toBe('end');
    await expect.poll(apiClients, { timeout: 5_000 }).toBe(0);
  });
});
