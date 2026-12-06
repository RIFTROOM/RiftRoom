import type { Session } from '../../domain/session.js';

/** Nest token of the port. */
export const SESSION_REPOSITORY = Symbol('SessionRepository');

export type NewSession = Omit<Session, 'revokedAt'>;

/**
 * Sessions (auth.sessions) — the source of truth; the cache only mirrors it. Implemented by
 * PrismaSessionRepository and an in-memory adapter in the module's tests; both pass
 * tests/session-repository.contract.ts (L7).
 */
export interface SessionRepository {
  /** Stores a new session. A token hash that is already stored is refused (unique index). */
  add(session: NewSession): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<Session | null>;
  /** Not revoked sessions of the user (expired ones included — revoking them is harmless). */
  findUnrevokedByUser(userId: string): Promise<Session[]>;
  /**
   * The user's **active** sessions at `now` — not revoked and within their idle and absolute lifetime — for the
   * session list (AUTH-6): `first` (if it is one of them) at the head, the others most recently seen first, at most
   * `limit` in all. Only rows of `userId` are ever read.
   */
  findActiveByUser(userId: string, now: Date, options: { readonly first?: string; readonly limit: number }): Promise<Session[]>;
  /**
   * Sets `last_seen_at` to `now` — only if the session is still unrevoked and not past its absolute expiry —
   * and returns the updated session; null when it is not (revoked or expired meanwhile).
   */
  touch(id: string, now: Date): Promise<Session | null>;
  /**
   * Marks the given sessions **of `userId`** revoked at `now`; already revoked ones keep their time, and an id of
   * another user's session (or an unknown one) changes nothing — ownership is part of the write, not only of the
   * caller's filter. Returns how many changed.
   */
  markRevoked(userId: string, ids: readonly string[], now: Date): Promise<number>;
}
