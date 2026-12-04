import 'reflect-metadata';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { type INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type ReadinessResponse, ReadinessResponseSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { DatabaseModule } from '../../src/platform/database/database.module.js';
import { createApiLogger } from '../../src/platform/observability/logger.js';
import { RedisModule } from '../../src/platform/redis/redis.module.js';
import { RedisService } from '../../src/platform/redis/redis.service.js';

/*
 * Each store fails on its own — stopped (connections refused) and frozen (`docker compose pause`: the
 * server accepts nothing and answers nothing) — while one API instance keeps running: readiness turns 503
 * for exactly that store, within its deadline, and returns to 200 by itself once the store is back.
 * Also: Redis unavailable at start-up, no command backlog during a Redis outage, and a bounded shutdown
 * while Redis is frozen.
 *
 * Only for the CI workflow's throw-away compose project: it stops containers, so it refuses to run
 * against anything else (see vitest.outage.config.ts).
 */
const PROJECT = process.env.COMPOSE_PROJECT_NAME ?? '';
if (process.env.RIFTROOM_OUTAGE_TESTS !== '1' || !/^riftroom-db-ci-\d+-\d+$/.test(PROJECT)) {
  throw new Error('Outage tests run only in CI: RIFTROOM_OUTAGE_TESTS=1 and a riftroom-db-ci-<run>-<attempt> compose project are required');
}

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const run = promisify(execFile);

/** `docker compose …` in the repository root, where COMPOSE_FILE is relative to. */
async function compose(...args: string[]): Promise<string> {
  const { stdout } = await run('docker', ['compose', ...args], { cwd: REPO_ROOT });
  return stdout;
}

/**
 * Unpauses / starts the services and waits until their healthchecks pass again. Not `up --wait`: a
 * container that was paused reports `unhealthy` for a moment after `unpause`, and `up --wait` fails on
 * that at once instead of waiting for the next successful check.
 */
async function restore(...services: string[]): Promise<void> {
  for (const service of services) await compose('unpause', service).catch(() => undefined);
  await compose('up', '--detach', ...services);
  const until = performance.now() + 120_000;
  for (const service of services) {
    const id = (await compose('ps', '--quiet', service)).trim();
    for (;;) {
      const { stdout } = await run('docker', ['inspect', '--format', '{{.State.Health.Status}}', id]);
      if (stdout.trim() === 'healthy') break;
      if (performance.now() > until) throw new Error(`${service} did not become healthy again`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

/** Deadline of one readiness check (READINESS_CHECK_TIMEOUT_MS) plus scheduling slack. */
const RESPONSE_BOUND_MS = 3_000;

@Module({ imports: [DatabaseModule, RedisModule] })
class ActivatesDatabaseAndRedis {}

async function startApi(): Promise<{ app: INestApplication; baseUrl: string; redis: RedisService }> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule, ActivatesDatabaseAndRedis] }).compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger: createApiLogger({ write: () => undefined }) });
  await app.listen(0, '127.0.0.1');
  return { app, baseUrl: await app.getUrl(), redis: app.get(RedisService) };
}

interface Readiness {
  readonly code: number;
  readonly body: ReadinessResponse;
  readonly text: string;
  readonly ms: number;
}

async function readiness(baseUrl: string): Promise<Readiness> {
  const started = performance.now();
  const response = await fetch(`${baseUrl}/api/health/ready`);
  const text = await response.text();
  return { code: response.status, body: ReadinessResponseSchema.parse(JSON.parse(text)), text, ms: performance.now() - started };
}

/** Polls readiness until it reports `checks`; every single answer must stay within RESPONSE_BOUND_MS. */
async function waitForChecks(baseUrl: string, checks: ReadinessResponse['checks'], timeoutMs = 90_000): Promise<Readiness> {
  const until = performance.now() + timeoutMs;
  let last: Readiness | undefined;
  while (performance.now() < until) {
    last = await readiness(baseUrl);
    expect(last.ms).toBeLessThan(RESPONSE_BOUND_MS);
    expect(last.text).not.toMatch(/127\.0\.0\.1|ECONNREFUSED|timed? ?out|5432|6379|:\/\//i);
    if (JSON.stringify(last.body.checks) === JSON.stringify(checks)) return last;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`readiness never reported ${JSON.stringify(checks)}; last: ${last?.text ?? 'none'}`);
}

const ALL_UP = { postgres: 'up', redis: 'up' } as const;

describe('readiness through PostgreSQL and Redis outages (one running API)', () => {
  let api: Awaited<ReturnType<typeof startApi>>;

  beforeAll(async () => {
    api = await startApi();
    const ready = await waitForChecks(api.baseUrl, ALL_UP, 30_000);
    expect(ready.code).toBe(200);
  });

  afterAll(async () => {
    // Whatever happened above, leave both services running and healthy for the workflow's later steps.
    await restore('postgres', 'redis');
    await api?.app.close();
  });

  it('PostgreSQL stopped: 503 with postgres down and redis up; back to 200 when it is started again', async () => {
    await compose('stop', 'postgres');
    const down = await waitForChecks(api.baseUrl, { postgres: 'down', redis: 'up' });
    expect(down.code).toBe(503);
    expect(down.body.status).toBe('not_ready');

    await restore('postgres');
    expect((await waitForChecks(api.baseUrl, ALL_UP)).code).toBe(200);
  });

  it('PostgreSQL frozen: every readiness answer still comes within the deadline (503); 200 after it resumes', async () => {
    await compose('pause', 'postgres');
    const down = await waitForChecks(api.baseUrl, { postgres: 'down', redis: 'up' });
    expect(down.code).toBe(503);
    // Repeated polling while frozen: each answer bounded (checked in waitForChecks), none piles up.
    const answers = await Promise.all(Array.from({ length: 5 }, () => readiness(api.baseUrl)));
    for (const answer of answers) {
      expect(answer.code).toBe(503);
      expect(answer.ms).toBeLessThan(RESPONSE_BOUND_MS);
    }

    await restore('postgres');
    expect((await waitForChecks(api.baseUrl, ALL_UP)).code).toBe(200);
  });

  it('Redis stopped: 503 with redis down and postgres up; writes fail at once and are not replayed; 200 after restart', async () => {
    await compose('stop', 'redis');
    const down = await waitForChecks(api.baseUrl, { postgres: 'up', redis: 'down' });
    expect(down.code).toBe(503);

    // No offline queue: a write during the outage is rejected immediately and never sent later.
    const key = `riftroom_test:${randomUUID()}:written-during-outage`;
    const started = performance.now();
    await expect(api.redis.setWithTtl(key, 'stale', 60)).rejects.toBeInstanceOf(Error);
    expect(performance.now() - started).toBeLessThan(200);
    expect((api.redis.client as unknown as { offlineQueue: { length: number } }).offlineQueue.length).toBe(0);

    await restore('redis');
    expect((await waitForChecks(api.baseUrl, ALL_UP)).code).toBe(200);
    expect(await api.redis.client.exists(key)).toBe(0);
  });

  it('Redis frozen: every readiness answer still comes within the deadline (503); 200 after it resumes', async () => {
    await compose('pause', 'redis');
    const down = await waitForChecks(api.baseUrl, { postgres: 'up', redis: 'down' });
    expect(down.code).toBe(503);

    await restore('redis');
    expect((await waitForChecks(api.baseUrl, ALL_UP)).code).toBe(200);
  });
});

describe('Redis unavailable at start-up, and shutdown while Redis is frozen', () => {
  afterAll(async () => {
    await restore('postgres', 'redis');
  });

  it('the API starts without Redis, reports it down, and becomes ready once Redis starts', async () => {
    await compose('stop', 'redis');
    const api = await startApi();
    try {
      expect((await waitForChecks(api.baseUrl, { postgres: 'up', redis: 'down' })).code).toBe(503);
      await restore('redis');
      expect((await waitForChecks(api.baseUrl, ALL_UP)).code).toBe(200);
    } finally {
      await api.app.close();
    }
    expect(api.redis.client.status).toBe('end');
  });

  it('app.close() finishes within its bound while Redis is frozen, and the client is closed for good', async () => {
    const api = await startApi();
    await waitForChecks(api.baseUrl, ALL_UP, 30_000);
    await compose('pause', 'redis');
    try {
      const started = performance.now();
      await api.app.close();
      expect(performance.now() - started).toBeLessThan(5_000);
      expect(api.redis.client.status).toBe('end');
    } finally {
      await restore('redis');
    }
  });
});
