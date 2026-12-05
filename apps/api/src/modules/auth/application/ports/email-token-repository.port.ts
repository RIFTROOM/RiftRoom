import type { EmailTokenPurpose } from '../../domain/email-token.js';

/** Nest token of the port. */
export const EMAIL_TOKEN_REPOSITORY = Symbol('EmailTokenRepository');

export interface NewEmailToken {
  /** UUIDv7. */
  readonly id: string;
  readonly userId: string;
  readonly purpose: EmailTokenPurpose;
  /** Lower-case hex SHA-256 of the token; the token itself never reaches the repository. */
  readonly tokenHash: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

/** What consuming a token found. Only `consumed` changed anything. */
export type EmailTokenUse =
  | { readonly kind: 'consumed'; readonly userId: string }
  /** It had been consumed before (a repeated or concurrent request): nothing changes. */
  | { readonly kind: 'already-used'; readonly userId: string }
  /** Unknown, expired, superseded, or of another purpose. */
  | { readonly kind: 'invalid' };

/**
 * E-mail tokens (auth.email_tokens). Implemented by PrismaEmailTokenRepository and by an in-memory adapter in the
 * tests; both pass tests/email-token-repository.contract.ts. Inside `UnitOfWork.run` the adapter joins the
 * transaction.
 */
export interface EmailTokenRepository {
  /**
   * Stores the token and supersedes (at `createdAt`) every other live token of the same user and purpose — only
   * the newest one works. Concurrent issues for one user are serialised: afterwards exactly one token is live.
   */
  issue(token: NewEmailToken): Promise<void>;
  /**
   * Consumes the live token with this hash and purpose, atomically: of concurrent calls exactly one gets
   * `consumed`; the others — and any later call — get `already-used`. A token past `expiresAt` at `now`, superseded
   * or unknown is `invalid`.
   */
  consume(tokenHash: string, purpose: EmailTokenPurpose, now: Date): Promise<EmailTokenUse>;
}
