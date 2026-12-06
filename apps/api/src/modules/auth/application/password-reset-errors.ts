/*
 * Errors of password reset that the inbound layer turns into HTTP answers. None carries an e-mail address, token,
 * password, user id or IP address. Rate limits use RequestRateLimitedError / RateLimitUnavailableError.
 */

/** The reset link is unknown, used, superseded, expired, malformed, or its account may not sign in. */
export class InvalidResetTokenError extends Error {
  readonly code = 'AUTH_INVALID_RESET_TOKEN';

  constructor() {
    super('The reset token is invalid');
    this.name = 'InvalidResetTokenError';
  }
}

/**
 * A store failed (PostgreSQL, or Redis while ending the sessions) and the unit of work was rolled back: nothing of
 * the request took effect — not the new password, not the consumption of the link — and the same link may be used
 * again. Never reported as a partial success.
 */
export class PasswordResetUnavailableError extends Error {
  readonly code = 'AUTH_PASSWORD_RESET_UNAVAILABLE';

  constructor() {
    super('Password reset is temporarily unavailable');
    this.name = 'PasswordResetUnavailableError';
  }
}
