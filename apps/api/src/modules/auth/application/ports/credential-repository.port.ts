/** Nest token of the port. */
export const CREDENTIAL_REPOSITORY = Symbol('CredentialRepository');

/**
 * Password hashes of users (auth.credentials). Implemented by PrismaCredentialRepository and an in-memory
 * adapter in the module's tests; both pass tests/credential-repository.contract.ts (L7).
 */
export interface CredentialRepository {
  /** Stores or replaces the user's password hash. */
  save(userId: string, passwordHash: string): Promise<void>;
  /** The user's password hash, or null when the user has none (or the id is malformed). */
  findHash(userId: string): Promise<string | null>;
}
