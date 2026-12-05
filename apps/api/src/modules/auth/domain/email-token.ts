/*
 * E-mail tokens (Stage 6.3, AUTH-1): single-use link tokens sent by e-mail. Plain TypeScript (L1, L2).
 *
 * - 256 random bits (the same generator as session tokens), only the SHA-256 hash is stored;
 * - valid for 24 hours from issue;
 * - a newer token of the same user and purpose supersedes the older ones — only the latest link works;
 * - consumed once, atomically: of two concurrent uses exactly one consumes it; using it again changes nothing.
 */

/** What a token is for. Password reset (Stage 6.5) adds its purpose. */
export type EmailTokenPurpose = 'verify_email';

export const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/** When a token issued at `issuedAt` stops working. */
export function emailTokenExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + EMAIL_TOKEN_TTL_MS);
}

/** The link token is unknown, expired or superseded (or malformed). Carries nothing of the token. */
export class InvalidEmailTokenError extends Error {
  readonly code = 'AUTH_INVALID_EMAIL_TOKEN';

  constructor() {
    super('The link is invalid or has expired');
    this.name = 'InvalidEmailTokenError';
  }
}
