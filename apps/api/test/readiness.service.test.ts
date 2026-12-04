import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ReadinessResponseSchema } from '@riftroom/contracts';
import { describe, expect, it } from 'vitest';
import { HealthModule } from '../src/platform/health/health.module.js';
import { POSTGRES_READINESS_PROBE, REDIS_READINESS_PROBE, type ReadinessProbe } from '../src/platform/health/readiness.js';
import { READINESS_TIMEOUT, ReadinessService } from '../src/platform/health/readiness.service.js';

const TIMEOUT_MS = 100;
const MARKER = 'SECRET-MARKER-7f3a redis://:pw@10.0.0.7:6379';

/** A probe whose answers the test controls. */
class ScriptedProbe implements ReadinessProbe {
  calls = 0;
  private settle: { resolve: () => void; reject: (error: unknown) => void } | undefined;

  constructor(private mode: 'up' | 'fail' | 'hang') {}

  setMode(mode: 'up' | 'fail' | 'hang'): void {
    this.mode = mode;
  }

  /** Settles a hanging call. */
  release(): void {
    this.settle?.resolve();
  }

  check(): Promise<void> {
    this.calls += 1;
    if (this.mode === 'up') return Promise.resolve();
    if (this.mode === 'fail') return Promise.reject(new Error(`connect ECONNREFUSED ${MARKER}`));
    return new Promise((resolve, reject) => {
      this.settle = { resolve, reject };
    });
  }
}

/**
 * The probes are providers of other modules (as DatabaseModule / RedisModule register them), not exported:
 * ReadinessService must find them anyway.
 */
async function readinessWith(probes: { postgres?: ScriptedProbe; redis?: ScriptedProbe }, timeoutMs = TIMEOUT_MS) {
  const providers = [
    ...(probes.postgres ? [{ provide: POSTGRES_READINESS_PROBE, useValue: probes.postgres }] : []),
    ...(probes.redis ? [{ provide: REDIS_READINESS_PROBE, useValue: probes.redis }] : []),
  ];
  @Module({ providers })
  class ActivatedDependenciesModule {}

  const moduleRef = await Test.createTestingModule({ imports: [HealthModule, ActivatedDependenciesModule] })
    .overrideProvider(READINESS_TIMEOUT)
    .useValue(timeoutMs)
    .compile();
  await moduleRef.init();
  return { service: moduleRef.get(ReadinessService), close: () => moduleRef.close() };
}

describe('ReadinessService', () => {
  it('is ready only when PostgreSQL and Redis both answer', async () => {
    const { service, close } = await readinessWith({ postgres: new ScriptedProbe('up'), redis: new ScriptedProbe('up') });
    try {
      const result = await service.check();
      expect(result).toEqual({ status: 'ready', service: 'riftroom-api', checks: { postgres: 'up', redis: 'up' } });
      expect(ReadinessResponseSchema.safeParse(result).success).toBe(true);
    } finally {
      await close();
    }
  });

  it('reports a dependency that was never activated as inactive, so the API is not ready', async () => {
    const { service, close } = await readinessWith({});
    try {
      expect(await service.check()).toEqual({ status: 'not_ready', service: 'riftroom-api', checks: { postgres: 'inactive', redis: 'inactive' } });
    } finally {
      await close();
    }
  });

  it.each([
    ['postgres', { postgres: 'down', redis: 'up' }],
    ['redis', { postgres: 'up', redis: 'down' }],
  ] as const)('a failing %s alone makes the API not ready, and the error text never reaches the result', async (failing, checks) => {
    const postgres = new ScriptedProbe(failing === 'postgres' ? 'fail' : 'up');
    const redis = new ScriptedProbe(failing === 'redis' ? 'fail' : 'up');
    const { service, close } = await readinessWith({ postgres, redis });
    try {
      const result = await service.check();
      expect(result).toEqual({ status: 'not_ready', service: 'riftroom-api', checks });
      expect(JSON.stringify(result)).not.toMatch(/ECONNREFUSED|SECRET-MARKER|10\.0\.0\.7|6379/);
    } finally {
      await close();
    }
  });

  it('a dependency that does not answer is down after the deadline, without holding the response', async () => {
    const postgres = new ScriptedProbe('hang');
    const { service, close } = await readinessWith({ postgres, redis: new ScriptedProbe('up') });
    try {
      const started = performance.now();
      expect((await service.check()).checks).toEqual({ postgres: 'down', redis: 'up' });
      const elapsed = performance.now() - started;
      expect(elapsed).toBeGreaterThanOrEqual(TIMEOUT_MS - 5);
      expect(elapsed).toBeLessThan(TIMEOUT_MS * 5);
    } finally {
      postgres.release();
      await close();
    }
  });

  it('never runs a second probe while one is still pending: repeated polling cannot pile up calls', async () => {
    const postgres = new ScriptedProbe('hang');
    const redis = new ScriptedProbe('up');
    const { service, close } = await readinessWith({ postgres, redis });
    try {
      // Concurrent and then sequential requests while PostgreSQL hangs.
      await Promise.all(Array.from({ length: 5 }, () => service.check()));
      expect((await service.check()).checks.postgres).toBe('down');
      expect(postgres.calls).toBe(1);
      expect(redis.calls).toBeGreaterThanOrEqual(2);

      // Once the pending call settles, the next request probes again — and sees the recovery.
      postgres.setMode('up');
      postgres.release();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(await service.check()).toEqual({ status: 'ready', service: 'riftroom-api', checks: { postgres: 'up', redis: 'up' } });
      expect(postgres.calls).toBe(2);
    } finally {
      await close();
    }
  });

  it('gives up a probe that stays pending for five deadlines, so a stuck call cannot hide a recovery', async () => {
    const postgres = new ScriptedProbe('hang');
    const { service, close } = await readinessWith({ postgres, redis: new ScriptedProbe('up') }, 20);
    try {
      expect((await service.check()).checks.postgres).toBe('down');
      await new Promise((resolve) => setTimeout(resolve, 20 * 5 + 30));
      postgres.setMode('up');
      expect((await service.check()).checks.postgres).toBe('up');
      expect(postgres.calls).toBe(2);
    } finally {
      postgres.release();
      await close();
    }
  });

  it('recovers when a failed dependency answers again', async () => {
    const redis = new ScriptedProbe('fail');
    const { service, close } = await readinessWith({ postgres: new ScriptedProbe('up'), redis });
    try {
      expect((await service.check()).status).toBe('not_ready');
      redis.setMode('up');
      expect((await service.check()).status).toBe('ready');
    } finally {
      await close();
    }
  });
});
