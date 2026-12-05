import type { Password } from '../../domain/password.js';

/** Nest token of the port; bound to the Argon2id adapter in auth.module.ts. */
export const PASSWORD_HASHER = Symbol('PasswordHasher');

/**
 * Password hashing (ARCHITECTURE §8: `PasswordHasher` → argon2id). Implemented by Argon2idPasswordHasher
 * (infrastructure/security, @node-rs/argon2).
 */
export interface PasswordHasher {
  /** A self-describing hash (PHC string) with a fresh random salt. */
  hash(password: Password): Promise<string>;
  /** Whether `password` matches `hash`. A malformed hash never matches (false, not an error). */
  verify(hash: string, password: Password): Promise<boolean>;
  /** Whether `hash` was made with other parameters than the current ones (rehash after a successful verify). */
  needsRehash(hash: string): boolean;
}

/**
 * The hasher is at capacity: too many hashes are running or waiting (Argon2id is memory- and CPU-heavy by design).
 * The request is refused at once instead of queueing without bound — 503, try again later.
 */
export class PasswordHasherBusyError extends Error {
  readonly code = 'AUTH_PASSWORD_HASHER_BUSY';

  constructor() {
    super('Password hashing is at capacity');
    this.name = 'PasswordHasherBusyError';
  }
}
