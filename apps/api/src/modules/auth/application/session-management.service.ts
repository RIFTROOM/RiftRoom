import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock.js';
import type { AuthenticatedSession } from '../../../shared/session-validator.js';
import { describeDevice, type DeviceSummary } from '../domain/device.js';
import { SESSION_REPOSITORY, type SessionRepository } from './ports/session-repository.port.js';
import { SessionsService } from './sessions.service.js';

/** Most sessions one list holds (the contract's SESSION_LIST_LIMIT). */
export const SESSION_LIST_LIMIT = 50;

/** One entry of the caller's session list: nothing of the stored row beyond these fields leaves the module. */
export interface SessionListEntry {
  readonly id: string;
  readonly current: boolean;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly device: DeviceSummary;
}

export interface SessionList {
  readonly sessions: readonly SessionListEntry[];
  /** The account has more active sessions than SESSION_LIST_LIMIT. */
  readonly truncated: boolean;
}

/** What ending one session did: whether it was the caller's own current session (then it is a sign-out). */
export interface RevokedSession {
  readonly endedCurrent: boolean;
}

/**
 * A store (PostgreSQL or Redis) failed: nothing is reported as done. For a revocation, either nothing changed or the
 * cache marks are written while the database row is not — a retry completes it (SessionsService reads PostgreSQL).
 */
export class SessionStoreUnavailableError extends Error {
  readonly code = 'AUTH_SESSION_STORE_UNAVAILABLE';

  constructor() {
    super('The session store is unavailable');
    this.name = 'SessionStoreUnavailableError';
  }
}

/**
 * Session management of a signed-in account (Stage 6.6, AUTH-6), docs/implementation/AUTH_SESSIONS.md. Every method
 * takes the caller as SessionGuard established it (`{ userId, sessionId }` of a valid session of an active, verified
 * account) and acts only on that user's sessions: the repository reads and revokes by `user_id`, so an id of another
 * account's session can neither be listed nor ended, and it is not told apart from an unknown id.
 *
 * Revocation reuses the protocol of SessionsService: Redis revocation marks first (all or none), then `revoked_at`.
 */
@Injectable()
export class SessionManagementService {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(SessionsService) private readonly lifecycle: SessionsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** The caller's active sessions — the current one first, then the most recently seen — at most SESSION_LIST_LIMIT. */
  async list(caller: AuthenticatedSession): Promise<SessionList> {
    const found = await this.available(() =>
      this.sessions.findActiveByUser(caller.userId, this.clock.now(), { first: caller.sessionId, limit: SESSION_LIST_LIMIT + 1 }),
    );
    return {
      sessions: found.slice(0, SESSION_LIST_LIMIT).map((session) => ({
        id: session.id,
        current: session.id === caller.sessionId,
        createdAt: session.createdAt,
        lastSeenAt: session.lastSeenAt,
        device: describeDevice(session.userAgent),
      })),
      truncated: found.length > SESSION_LIST_LIMIT,
    };
  }

  /**
   * Ends one of the caller's sessions. Idempotent and indistinguishable: another user's, an unknown and an already
   * ended session change nothing and resolve the same. `endedCurrent` when it was the caller's own session — the
   * cookie is then to be cleared, as at sign-out.
   */
  async revoke(caller: AuthenticatedSession, sessionId: string): Promise<RevokedSession> {
    await this.available(() => this.lifecycle.revoke(sessionId.toLowerCase(), caller.userId));
    return { endedCurrent: sessionId.toLowerCase() === caller.sessionId };
  }

  /** Ends every other session of the caller that exists now; the current one is never among them. Returns how many. */
  revokeOthers(caller: AuthenticatedSession): Promise<number> {
    return this.available(() => this.lifecycle.revokeUserSessions(caller.userId, { exceptSessionId: caller.sessionId }));
  }

  private async available<T>(step: () => Promise<T>): Promise<T> {
    try {
      return await step();
    } catch {
      throw new SessionStoreUnavailableError();
    }
  }
}
