import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { API_SERVICE_NAME, type DependencyState, type ReadinessDependency, type ReadinessResponse } from '@riftroom/contracts';
import { POSTGRES_READINESS_PROBE, REDIS_READINESS_PROBE, type ReadinessProbe } from './readiness.js';

const PROBE_TOKENS: Readonly<Record<ReadinessDependency, symbol>> = {
  postgres: POSTGRES_READINESS_PROBE,
  redis: REDIS_READINESS_PROBE,
};

/** A probe still pending after this many deadlines is abandoned and a new one may start. */
const STALE_PROBE_FACTOR = 5;

/** Overridable in tests (a shorter deadline). */
export const READINESS_TIMEOUT = Symbol('READINESS_TIMEOUT');

/**
 * Readiness of the API (`GET /api/health/ready`): checks every dependency in parallel, each against its
 * own deadline, and reports only a state per dependency — never an error, host, port or URL.
 *
 * At most one check per dependency is in flight: while a probe has not settled (a frozen server, a
 * connection that hangs) later requests wait on that same probe, against their own deadline, instead of
 * starting another one. Repeated readiness polling therefore cannot pile up queries on a failing store.
 * A probe that has not settled after STALE_PROBE_FACTOR deadlines is given up, so one stuck call cannot
 * keep a recovered dependency `down` for ever.
 */
@Injectable()
export class ReadinessService implements OnApplicationBootstrap {
  private readonly probes = new Map<ReadinessDependency, ReadinessProbe>();
  private readonly inFlight = new Map<ReadinessDependency, { readonly run: Promise<void>; readonly startedAt: number }>();

  constructor(
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(READINESS_TIMEOUT) private readonly timeoutMs: number,
  ) {}

  /** Finds the probes of the activated dependencies, once all modules are initialised. */
  onApplicationBootstrap(): void {
    for (const [dependency, token] of Object.entries(PROBE_TOKENS) as [ReadinessDependency, symbol][]) {
      const probe = this.findProbe(token);
      if (probe) this.probes.set(dependency, probe);
    }
  }

  async check(): Promise<ReadinessResponse> {
    const [postgres, redis] = await Promise.all([this.stateOf('postgres'), this.stateOf('redis')]);
    const checks = { postgres, redis };
    const ready = Object.values(checks).every((state) => state === 'up');
    return { status: ready ? 'ready' : 'not_ready', service: API_SERVICE_NAME, checks };
  }

  private findProbe(token: symbol): ReadinessProbe | undefined {
    try {
      // strict: false — the probe is a provider of DatabaseModule / RedisModule, wherever it was imported.
      return this.moduleRef.get<ReadinessProbe>(token, { strict: false });
    } catch {
      return undefined;
    }
  }

  private async stateOf(dependency: ReadinessDependency): Promise<DependencyState> {
    const probe = this.probes.get(dependency);
    if (!probe) return 'inactive';

    let current = this.inFlight.get(dependency);
    if (!current || Date.now() - current.startedAt > STALE_PROBE_FACTOR * this.timeoutMs) {
      const run: Promise<void> = Promise.resolve()
        .then(() => probe.check())
        .finally(() => {
          if (this.inFlight.get(dependency)?.run === run) this.inFlight.delete(dependency);
        });
      current = { run, startedAt: Date.now() };
      this.inFlight.set(dependency, current);
    }
    const probeRun = current.run;

    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<DependencyState>((resolve) => {
      timer = setTimeout(() => resolve('down'), this.timeoutMs);
    });
    try {
      // The error itself is dropped on purpose: it may carry an address or a driver message.
      return await Promise.race([probeRun.then((): DependencyState => 'up', (): DependencyState => 'down'), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }
}

