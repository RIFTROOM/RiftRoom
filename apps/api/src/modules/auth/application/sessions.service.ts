import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock.js';
import { ID_GENERATOR, type IdGenerator } from '../../../shared/id-generator.js';
import type { AuthenticatedSession } from '../../../shared/session-validator.js';
import {
  SESSION_ABSOLUTE_LIFETIME_MS,
  SESSION_CACHE_FILL_DEADLINE_MS,
  SESSION_REVOCATION_MARK_TTL_SECONDS,
  SessionNotAllowedError,
  cacheTtlSeconds,
  isTouchDue,
  isWithinLifetime,
  storableUserAgent,
  type Session,
} from '../domain/session.js';
import { SESSION_CACHE, type CachedSession, type SessionCache, type SessionCacheLookup } from './ports/session-cache.port.js';
import { SESSION_REPOSITORY, type SessionRepository } from './ports/session-repository.port.js';
import { SESSION_SOCKETS, type SessionSockets } from './ports/session-sockets.port.js';
import { SESSION_TOKENS, type SessionTokens } from './ports/session-tokens.port.js';
import { USER_DIRECTORY, type UserDirectory } from './ports/user-directory.port.js';

/** Where a new session comes from (stored for the session list, AUTH-6). */
export interface SessionOrigin {
  readonly ip?: string | null;
  readonly userAgent?: string | null;
}

/** A new session as its creator needs it: the token goes into the cookie once and is not kept anywhere. */
export interface StartedSession {
  readonly sessionId: string;
  readonly token: string;
  readonly expiresAt: Date;
}

/**
 * Sessions (SECURITY §2): creation, validation through the cache, revocation. The database is the source of
 * truth; Redis is a cache that is never trusted beyond what this protocol guarantees:
 *
 * - **Expiry** is decided on every validation from the stored times — also for a cached entry, which carries
 *   them — and a cache entry never outlives the session (cacheTtlSeconds). An expired session is never accepted,
 *   whatever the cache holds.
 * - **Revocation** first replaces the cache entries with revocation marks (all or none), then writes
 *   `revoked_at`. If the marks cannot be written, revocation fails and nothing is revoked — the database and
 *   the cache never disagree in the session's favour. A validation fills the cache only with `fillIfAbsent`,
 *   which cannot replace a mark, and only within SESSION_CACHE_FILL_DEADLINE_MS of its database read, so a read
 *   from before the revocation cannot outlive the mark either.
 * - **Cache outage**: validation reads the database (the truth) and does not cache; revocation fails (see
 *   above). **Database outage**: validation rejects — it never answers from a guess.
 * - **Open sockets** (Stage 7.5): after `revoked_at` is written, the sessions' sockets are disconnected on every
 *   instance (SessionSockets); a reconnect is validated again at its handshake.
 */
@Injectable()
export class SessionsService {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(SESSION_CACHE) private readonly cache: SessionCache,
    @Inject(SESSION_TOKENS) private readonly tokens: SessionTokens,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(SESSION_SOCKETS) private readonly sockets: SessionSockets,
  ) {}

  /**
   * Starts a session for an active user with a new token (also at every sign-in: no session fixation).
   * Throws SessionNotAllowedError for an unknown or suspended user.
   */
  async start(userId: string, origin: SessionOrigin = {}): Promise<StartedSession> {
    if ((await this.users.standingOf(userId)) !== 'active') throw new SessionNotAllowedError();
    const { token, hash } = this.tokens.issue();
    const now = this.clock.now();
    const session = {
      id: this.ids.next(),
      userId,
      tokenHash: hash,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_LIFETIME_MS),
      ip: origin.ip ?? null,
      userAgent: storableUserAgent(origin.userAgent),
    };
    await this.sessions.add(session);
    return { sessionId: session.id, token, expiresAt: session.expiresAt };
  }

  /** The SessionValidator contract (shared/session-validator.ts). */
  async validate(token: string): Promise<AuthenticatedSession | null> {
    const hash = this.tokens.hashOf(token);
    if (hash === null) return null;
    const now = this.clock.now();

    const cached = await this.cache.get(hash).then(
      (lookup): SessionCacheLookup | 'unavailable' => lookup,
      () => 'unavailable' as const,
    );
    if (cached !== 'unavailable') {
      if (cached.kind === 'revoked') return null;
      if (cached.kind === 'session') return isWithinLifetime(cached.session, now) ? authenticated(cached.session) : null;
    }

    let session: Session | null = await this.sessions.findByTokenHash(hash);
    if (session === null || session.revokedAt !== null || !isWithinLifetime(session, now)) return null;
    if (isTouchDue(session, now)) {
      session = await this.sessions.touch(session.id, now);
      if (session === null) return null;
    }

    const entry = { sessionId: session.id, userId: session.userId, lastSeenAt: session.lastSeenAt, expiresAt: session.expiresAt };
    const ttl = cacheTtlSeconds(entry, now);
    const inTime = this.clock.now().getTime() - now.getTime() < SESSION_CACHE_FILL_DEADLINE_MS;
    // Best effort: a cache that fails here only costs the next validation a database read.
    if (cached !== 'unavailable' && ttl > 0 && inTime) await this.cache.fillIfAbsent(hash, entry, ttl).catch(() => undefined);
    return authenticated(entry);
  }

  /**
   * Who a token's session belongs to, without any side effect (Stage 6.7, GET /api/auth/session): the same answer
   * as `validate` — the cache first (a revocation mark wins), then PostgreSQL — but `last_seen_at` is never touched
   * and the cache is never filled. A cache that fails is skipped (the database decides); a database that fails
   * rejects.
   */
  async inspect(token: string): Promise<AuthenticatedSession | null> {
    const hash = this.tokens.hashOf(token);
    if (hash === null) return null;
    const now = this.clock.now();
    const cached = await this.cache.get(hash).then(
      (lookup): SessionCacheLookup | 'unavailable' => lookup,
      () => 'unavailable' as const,
    );
    if (cached !== 'unavailable') {
      if (cached.kind === 'revoked') return null;
      if (cached.kind === 'session') return isWithinLifetime(cached.session, now) ? authenticated(cached.session) : null;
    }
    const session = await this.sessions.findByTokenHash(hash);
    if (session === null || session.revokedAt !== null || !isWithinLifetime(session, now)) return null;
    return { userId: session.userId, sessionId: session.id };
  }

  /**
   * Revokes the session presented for sign-out. Read PostgreSQL directly: if an earlier attempt wrote
   * the Redis tombstone but failed to persist revocation, a retry still completes the database write.
   */
  async revokeToken(token: string): Promise<void> {
    const hash = this.tokens.hashOf(token);
    if (hash === null) return;
    const session = await this.sessions.findByTokenHash(hash);
    if (session !== null && session.revokedAt === null) await this.revokeAll([session]);
  }

  /**
   * Ends one session of the user (AUTH-4, AUTH-6). Idempotent: a session that is already revoked, another user's or an
   * unknown one ends nothing and resolves the same (0). Rejects — revoking nothing — when the cache is unreachable.
   */
  async revoke(sessionId: string, userId: string): Promise<number> {
    const sessions = (await this.sessions.findUnrevokedByUser(userId)).filter(({ id }) => id === sessionId);
    return this.revokeAll(sessions);
  }

  /**
   * Ends every session of the user — except `exceptSessionId`, if given (AUTH-5, AUTH-6) — that exists when
   * called. Returns how many were ended. Rejects — revoking nothing — when the cache is unreachable.
   */
  async revokeUserSessions(userId: string, { exceptSessionId }: { exceptSessionId?: string } = {}): Promise<number> {
    const sessions = (await this.sessions.findUnrevokedByUser(userId)).filter(({ id }) => id !== exceptSessionId);
    return this.revokeAll(sessions);
  }

  /** All of one user's sessions (every caller passes sessions read for one user). */
  private async revokeAll(sessions: readonly Session[]): Promise<number> {
    if (sessions.length === 0) return 0;
    const [{ userId }] = sessions as [Session, ...Session[]];
    // Marks first: if they cannot be written, nothing is revoked (and the caller learns it failed).
    await this.cache.markRevoked(
      sessions.map(({ tokenHash }) => tokenHash),
      SESSION_REVOCATION_MARK_TTL_SECONDS,
    );
    const ids = sessions.map(({ id }) => id);
    const revoked = await this.sessions.markRevoked(userId, ids, this.clock.now());
    // Then their open sockets, on every instance (Stage 7.5). Only after the revocation is durable — and never able to
    // undo or fail it: a socket that missed this is refused at its next handshake and by the periodic recheck.
    await this.sockets.disconnect(ids).catch(() => undefined);
    return revoked;
  }
}

function authenticated({ sessionId, userId }: CachedSession): AuthenticatedSession {
  return { userId, sessionId };
}
