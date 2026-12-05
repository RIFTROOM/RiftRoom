import type { SessionTokens } from './session-tokens.port.js';

/** Nest token of the port. */
export const EMAIL_TOKENS = Symbol('EmailTokens');

/**
 * Link tokens for e-mails (domain/email-token.ts): the same kind of secret as a session token — 256 random bits
 * from a CSPRNG, base64url (43 characters, safe in a URL fragment), stored only as SHA-256 — under their own
 * token, so the two uses can part ways later. Bound to CryptoSessionTokens.
 */
export type EmailTokens = SessionTokens;
