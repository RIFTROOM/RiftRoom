/**
 * Readiness contract between platform/health and the platform modules that own a data store. The health
 * controller depends only on this — never on Prisma or ioredis (B5 / B7).
 *
 * A probe is registered by the module that owns the client (DatabaseModule, RedisModule), so it exists
 * only when that dependency has been activated; a dependency without a probe is reported `inactive`.
 */
export interface ReadinessProbe {
  /** Resolves when the dependency answered; rejects (with anything) when it did not. */
  check(): Promise<void>;
}

/** Registered by DatabaseModule (platform/database). */
export const POSTGRES_READINESS_PROBE = Symbol('POSTGRES_READINESS_PROBE');
/** Registered by RedisModule (platform/redis). */
export const REDIS_READINESS_PROBE = Symbol('REDIS_READINESS_PROBE');

/** Deadline of one dependency check; past it the dependency is `down`. */
export const READINESS_CHECK_TIMEOUT_MS = 2_000;
