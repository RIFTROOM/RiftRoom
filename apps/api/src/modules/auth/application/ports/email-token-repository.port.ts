import type { EmailTokenPurpose } from '../../domain/email-token.js';

/** Nest token of the port. */
export const EMAIL_TOKEN_REPOSITORY = Symbol('EmailTokenRepository');

/** A token to store. No times: the repository reads them from the store's clock once it holds the lock. */
export interface NewEmailToken {
  /** UUIDv7. */
  readonly id: string;
  readonly userId: string;
  readonly purpose: EmailTokenPurpose;
  /** Lower-case hex SHA-256 of the token; the token itself never reaches the repository. */
  readonly tokenHash: string;
}

/** When a stored token was issued and when it stops working (`createdAt` + the purpose's lifetime). */
export interface IssuedEmailToken {
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

/** What consuming a token found. Only `consumed` changed anything. */
export type EmailTokenUse =
  /** `at`: the store's time of the consumption — use it for what the consumption completes (`emailVerifiedAt`). */
  | { readonly kind: 'consumed'; readonly userId: string; readonly at: Date }
  /** It had been consumed before (a repeated or concurrent request): nothing changes. */
  | { readonly kind: 'already-used'; readonly userId: string }
  /** Unknown, expired, superseded, or of another purpose. */
  | { readonly kind: 'invalid' };

/**
 * E-mail tokens (auth.email_tokens). Implemented by PrismaEmailTokenRepository and by an in-memory adapter in the
 * tests; both pass tests/email-token-repository.contract.ts. Meant to run inside `UnitOfWork.run`: the adapter joins
 * the transaction, and its lock is held until the unit of work ends.
 *
 * **One lock per user and purpose** serialises everything that issues or consumes that user's tokens of that purpose
 * (`lock`, `issue`, `consume` all take it; taking it again in the same unit of work is a no-op).
 * **Lock order:** this lock first, then the token rows, then the account row (`users.users`, e.g. marking the address
 * verified). A unit of work that creates the account takes the lock only after inserting it — no other transaction
 * can know the new id before the commit, so no cycle can form.
 *
 * **Time:** one clock — the store's — read after the lock is held, so a request that waited for the lock cannot carry
 * an older time than the work it waited for, and API instances with different clocks agree. An instant used for a
 * token is never earlier than the newest token of the same user and purpose (nor, for a consumption, than the token
 * itself): the time CHECKs hold even when a row was written by a clock running ahead.
 */
export interface EmailTokenRepository {
  /** Takes the lock of this user's tokens of this purpose, for the rest of the unit of work. */
  lock(userId: string, purpose: EmailTokenPurpose): Promise<void>;
  /**
   * Under the lock: supersedes every live token of the same user and purpose at the issue instant and stores the new
   * one, valid for the purpose's lifetime (emailTokenLifetimeMs) from that instant — only the newest one works. Afterwards exactly one token of
   * the user and purpose is live, also with concurrent issues.
   */
  issue(token: NewEmailToken): Promise<IssuedEmailToken>;
  /**
   * Finds the token's user, takes that user's lock, then consumes the live token with this hash and purpose,
   * atomically: of concurrent calls exactly one gets `consumed`; the others — and any later call — get
   * `already-used`. A token expired at the consumption instant, superseded or unknown is `invalid`.
   */
  consume(tokenHash: string, purpose: EmailTokenPurpose): Promise<EmailTokenUse>;
  /**
   * A look without a lock: the user of a live token (unused, not superseded, not expired at the store's time) with
   * this hash and purpose, or null. Lets a caller refuse a dead link before costly work (hashing a new password);
   * never a decision — `consume` under the lock decides.
   */
  ownerOfLive(tokenHash: string, purpose: EmailTokenPurpose): Promise<string | null>;
}
