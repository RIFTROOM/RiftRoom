import type { AuthenticatedSession, SessionValidator } from '../../../../shared/session-validator.js';

/*
 * The public API of the `auth` module for other backend modules and the platform (ARCHITECTURE §5.1).
 */

export interface AuthFacade extends SessionValidator {
  /** SessionValidator: the session behind a cookie token, or null. */
  validate(token: string): Promise<AuthenticatedSession | null>;
  /**
   * Ends every current session of the user, except `exceptSessionId` if given (password change, suspension).
   * Returns how many were ended; rejects — ending none — if that cannot be done consistently (the session cache
   * is unreachable).
   */
  revokeUserSessions(userId: string, options?: { readonly exceptSessionId?: string }): Promise<number>;
}

/** Nest token of the facade; AuthModule exports it. */
export const AUTH_FACADE = Symbol('AuthFacade');
