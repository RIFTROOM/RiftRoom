/*
 * SessionValidator — the port through which platform code (platform/http now, platform/realtime in Stage 7)
 * checks a session (ARCHITECTURE §8). Backend shared kernel: platform may not import modules (B4), so the
 * contract lives here and the `auth` module implements it (AuthFacade) and binds SESSION_VALIDATOR.
 */

/** The authenticated caller: who, and through which session. Nothing else — no token, no personal data. */
export interface AuthenticatedSession {
  readonly userId: string;
  readonly sessionId: string;
}

export interface SessionValidator {
  /**
   * The session behind a cookie token, or null when there is none: unknown, malformed, expired or revoked token.
   * Rejects only when the answer cannot be determined (the database is unreachable) — never resolves to a
   * session it could not verify.
   */
  validate(token: string): Promise<AuthenticatedSession | null>;
}

/** Nest injection token for the SessionValidator port. */
export const SESSION_VALIDATOR = Symbol('SessionValidator');
