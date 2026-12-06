/** Nest token of the port. */
export const CREDENTIAL_REPOSITORY = Symbol('CredentialRepository');

/** A stored password: its Argon2id hash and the version of the password (not of the hash). */
export interface StoredCredential {
  readonly passwordHash: string;
  /** 1 for the first password; one more for every new password. A rehash of the same password keeps it. */
  readonly version: number;
}

/**
 * Password hashes of users (auth.credentials). Implemented by PrismaCredentialRepository and an in-memory
 * adapter in the module's tests; both pass tests/credential-repository.contract.ts (L7). Inside `UnitOfWork.run`
 * the adapter joins the transaction.
 *
 * Concurrency (Stage 6.5, docs/implementation/AUTH_PASSWORD_RESET.md): a new password (`save`) and a rehash write
 * the credential row; sign-in reads its version under a shared row lock (`lockVersion`) before it starts a session.
 * The row is taken before any session row — the same order as a password reset (token lock, token rows, credential
 * row, session rows).
 */
export interface CredentialRepository {
  /** Stores the user's first password (version 1) or replaces it with a new one (version + 1). */
  save(userId: string, passwordHash: string): Promise<void>;
  /** The user's stored password, or null when the user has none (or the id is malformed). */
  find(userId: string): Promise<StoredCredential | null>;
  /**
   * Replaces the hash of the *same* password (newer Argon2id parameters) — only if the stored hash is still
   * `previousHash`, so a password changed meanwhile is never overwritten. The version stays. Returns whether it wrote.
   */
  rehash(userId: string, previousHash: string, newHash: string): Promise<boolean>;
  /**
   * The current password version, with the row locked against changes (shared lock) until the unit of work ends;
   * null without a credential. Waits for a change in progress and then reads its result.
   */
  lockVersion(userId: string): Promise<number | null>;
}
