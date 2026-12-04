import type { SessionLifetime } from '../../domain/session.js';

/** Nest token of the port. */
export const SESSION_CACHE = Symbol('SessionCache');

/** What the cache keeps for a validated session: enough to decide again without the database. */
export interface CachedSession extends SessionLifetime {
  readonly sessionId: string;
  readonly userId: string;
}

export type SessionCacheLookup =
  | { readonly kind: 'miss' }
  /** The session was revoked recently: deny, do not ask the database. */
  | { readonly kind: 'revoked' }
  | { readonly kind: 'session'; readonly session: CachedSession };

/**
 * The session cache (SECURITY §2: Redis `session:{hash}`, TTL ≤ 5 min), keyed by the token hash. Implemented by
 * RedisSessionCache and an in-memory adapter in the module's tests; both pass tests/session-cache.contract.ts.
 *
 * Every method rejects when the cache cannot be reached; SessionService decides what that means (fail closed).
 */
export interface SessionCache {
  get(tokenHash: string): Promise<SessionCacheLookup>;
  /**
   * Caches a validated session for `ttlSeconds` — only if there is no entry for the hash yet. In particular it
   * never replaces a revocation mark: a validation that read the session before it was revoked cannot bring
   * it back.
   */
  fillIfAbsent(tokenHash: string, session: CachedSession, ttlSeconds: number): Promise<void>;
  /**
   * Replaces the entries of all `tokenHashes` with revocation marks for `ttlSeconds`, atomically: all or none.
   * Rejects if that cannot be guaranteed.
   */
  markRevoked(tokenHashes: readonly string[], ttlSeconds: number): Promise<void>;
}
