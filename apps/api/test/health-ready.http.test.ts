import 'reflect-metadata';
import { type INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ReadinessResponseSchema } from '@riftroom/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { DatabaseModule } from '../src/platform/database/database.module.js';
import { DATABASE_ENV } from '../src/platform/database/prisma.service.js';
import { createApiLogger } from '../src/platform/observability/logger.js';
import { RedisModule } from '../src/platform/redis/redis.module.js';
import { REDIS_ENV } from '../src/platform/redis/redis.service.js';

const SECRET = 'READY-PASSWORD-MARKER-60ab';
// Nothing listens on port 1 of the loopback interface.
const UNREACHABLE = {
  DATABASE_URL: `postgresql://riftroom:${SECRET}@127.0.0.1:1/riftroom`,
  REDIS_URL: `redis://:${SECRET}@127.0.0.1:1/0`,
};

/** Stands in for module infrastructure that activates both stores. */
@Module({ imports: [DatabaseModule, RedisModule] })
class ActivatesDatabaseAndRedis {}

async function start(imports: unknown[], env?: Record<string, string>): Promise<{ app: INestApplication; baseUrl: string }> {
  let builder = Test.createTestingModule({ imports: imports as never[] });
  if (env) builder = builder.overrideProvider(DATABASE_ENV).useValue(env).overrideProvider(REDIS_ENV).useValue(env);
  const moduleRef = await builder.compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger: createApiLogger({ write: () => undefined }) });
  await app.listen(0, '127.0.0.1');
  return { app, baseUrl: await app.getUrl() };
}

describe('GET /api/health/ready (HTTP)', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('the regular API (no module activates PostgreSQL or Redis yet) is not ready: 503, both inactive; /api/health stays 200', async () => {
    const started = await start([AppModule]);
    app = started.app;

    const ready = await fetch(`${started.baseUrl}/api/health/ready`);
    expect(ready.status).toBe(503);
    expect(ready.headers.get('content-type')).toMatch(/application\/json/);
    expect(ready.headers.get('cache-control')).toBe('no-store');
    expect(ReadinessResponseSchema.parse(await ready.json())).toEqual({
      status: 'not_ready',
      service: 'riftroom-api',
      checks: { postgres: 'inactive', redis: 'inactive' },
    });

    const live = await fetch(`${started.baseUrl}/api/health`);
    expect(live.status).toBe(200);
    expect(await live.json()).toEqual({ status: 'ok', service: 'riftroom-api' });
  });

  it('activated but unreachable PostgreSQL and Redis: 503, both down, quickly, with no error text, address or secret', async () => {
    const started = await start([AppModule, ActivatesDatabaseAndRedis], UNREACHABLE);
    app = started.app;

    const begin = performance.now();
    const ready = await fetch(`${started.baseUrl}/api/health/ready`);
    expect(performance.now() - begin).toBeLessThan(3_000);
    expect(ready.status).toBe(503);
    const text = await ready.text();
    expect(ReadinessResponseSchema.parse(JSON.parse(text))).toEqual({
      status: 'not_ready',
      service: 'riftroom-api',
      checks: { postgres: 'down', redis: 'down' },
    });
    expect(text).not.toMatch(/127\.0\.0\.1|ECONNREFUSED|:1\b|riftroom:|postgres(ql)?:\/\/|redis:\/\//);
    expect(text).not.toContain(SECRET);
  });

  it('is served only under the /api prefix', async () => {
    const started = await start([AppModule]);
    app = started.app;

    expect((await fetch(`${started.baseUrl}/health/ready`)).status).toBe(404);
  });
});
