/** Nest token of the port. */
export const SESSION_TOKENS = Symbol('SessionTokens');

export interface IssuedToken {
  /** The secret for the cookie. Returned once, never stored or logged. */
  readonly token: string;
  /** What is stored and used as the cache key: lower-case hex SHA-256 of the token. */
  readonly hash: string;
}

/**
 * Session tokens (SECURITY §2): 256 random bits from a CSPRNG, opaque. Implemented by CryptoSessionTokens
 * (infrastructure/security, node:crypto — application code imports no Node built-ins, L5).
 */
export interface SessionTokens {
  issue(): IssuedToken;
  /** The hash of a well-formed token; null for anything that cannot be one of ours (no lookup is made then). */
  hashOf(token: string): string | null;
}
