/*
 * E-mail tokens (Stage 6.3 AUTH-1, Stage 6.5 AUTH-5): single-use link tokens sent by e-mail. Plain TypeScript (L1, L2).
 *
 * - 256 random bits (the same generator as session tokens), only the SHA-256 hash is stored;
 * - valid for the purpose's lifetime from issue: 24 hours to verify an address, 30 minutes to reset a password
 *   (SECURITY §2);
 * - a newer token of the same user and purpose supersedes the older ones — only the latest link works; purposes are
 *   independent: a token of one purpose is never accepted for another;
 * - consumed once, atomically: of two concurrent uses exactly one consumes it; using it again changes nothing.
 */

/** What a token is for. */
export type EmailTokenPurpose = 'verify_email' | 'reset_password';

/** Lifetime of an e-mail verification token. */
export const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
/** Lifetime of a password reset token (SECURITY §2: 30 minutes). */
export const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

const LIFETIME_MS: Readonly<Record<EmailTokenPurpose, number>> = {
  verify_email: EMAIL_TOKEN_TTL_MS,
  reset_password: PASSWORD_RESET_TOKEN_TTL_MS,
};

/** How long a token of this purpose works. */
export function emailTokenLifetimeMs(purpose: EmailTokenPurpose): number {
  return LIFETIME_MS[purpose];
}

/** When a token of `purpose` issued at `issuedAt` stops working. */
export function emailTokenExpiry(issuedAt: Date, purpose: EmailTokenPurpose = 'verify_email'): Date {
  return new Date(issuedAt.getTime() + emailTokenLifetimeMs(purpose));
}

/** The link token is unknown, expired or superseded (or malformed). Carries nothing of the token. */
export class InvalidEmailTokenError extends Error {
  readonly code = 'AUTH_INVALID_EMAIL_TOKEN';

  constructor() {
    super('The link is invalid or has expired');
    this.name = 'InvalidEmailTokenError';
  }
}
