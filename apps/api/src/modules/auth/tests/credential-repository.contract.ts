import { randomUUIDv7 } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { CredentialRepository } from '../application/ports/credential-repository.port.js';

/** A syntactically valid Argon2id PHC string (the database admits nothing else). */
const fakeHash = (marker: string) => `$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$${marker}`;

/**
 * The contract of the CredentialRepository port (L7): in-memory in unit tests, Prisma on PostgreSQL 18.
 * `existingUser` gives the id of an account that exists — on PostgreSQL a credential needs one (foreign key).
 */
export function describeCredentialRepositoryContract(
  adapter: string,
  repository: () => CredentialRepository,
  existingUser: () => Promise<string>,
): void {
  describe(`CredentialRepository contract — ${adapter}`, () => {
    it('stores a hash and finds it by user id', async () => {
      const userId = await existingUser();
      await repository().save(userId, fakeHash('one'));
      expect(await repository().findHash(userId)).toBe(fakeHash('one'));
    });

    it('replaces the hash of the same user (one password per user)', async () => {
      const userId = await existingUser();
      await repository().save(userId, fakeHash('old'));
      await repository().save(userId, fakeHash('new'));
      expect(await repository().findHash(userId)).toBe(fakeHash('new'));
    });

    it('finds nothing for a user without a password or a malformed id', async () => {
      expect(await repository().findHash(randomUUIDv7())).toBeNull();
      expect(await repository().findHash('not-a-uuid')).toBeNull();
    });
  });
}
