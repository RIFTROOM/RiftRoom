import type { Redis } from 'ioredis';

/*
 * The Redis connections platform/realtime works with (Stage 7.1). platform/realtime does not activate Redis itself
 * (rule B7: only platform/redis and modules/<module>/infrastructure import RedisModule) — the module that activates
 * realtime provides REALTIME_BROKER (modules/auth/infrastructure/realtime) from RedisService.
 */
export interface RealtimeBroker {
  /** Ordinary commands: Redis TIME (ServerTime) and the per-user connection registry. The application's own client. */
  readonly commands: Redis;
  /** Publisher of the Socket.IO Redis adapter. */
  readonly publisher: Redis;
  /** Subscriber of the Socket.IO Redis adapter (subscribed state only). */
  readonly subscriber: Redis;
}

/** Nest injection token of the RealtimeBroker. */
export const REALTIME_BROKER = Symbol('RealtimeBroker');
