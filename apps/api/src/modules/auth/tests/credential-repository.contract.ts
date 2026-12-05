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
    it('stores a first password as version 1 and finds it by user id', async () => {
      const userId = await existingUser();
      await repository().save(userId, fakeHash('one'));
      expect(await repository().find(userId)).toEqual({ passwordHash: fakeHash('one'), version: 1 });
      expect(await repository().lockVersion(userId)).toBe(1);
    });

    it('a new password replaces the old one and raises the version (one password per user)', async () => {
      const userId = await existingUser();
      await repository().save(userId, fakeHash('old'));
      await repository().save(userId, fakeHash('new'));
      expect(await repository().find(userId)).toEqual({ passwordHash: fakeHash('new'), version: 2 });
      expect(await repository().lockVersion(userId)).toBe(2);
    });

    it('a rehash replaces the hash only while it is still the expected one, and keeps the version', async () => {
      const userId = await existingUser();
      await repository().save(userId, fakeHash('first'));
      expect(await repository().rehash(userId, fakeHash('first'), fakeHash('rehashed'))).toBe(true);
      expect(await repository().find(userId)).toEqual({ passwordHash: fakeHash('rehashed'), version: 1 });

      // A new password arrived after the old one was checked: the late rehash of the old password writes nothing.
      await repository().save(userId, fakeHash('reset'));
      expect(await repository().rehash(userId, fakeHash('rehashed'), fakeHash('old-again'))).toBe(false);
      expect(await repository().find(userId)).toEqual({ passwordHash: fakeHash('reset'), version: 2 });
    });

    it('finds nothing for a user without a password or a malformed id', async () => {
      expect(await repository().find(randomUUIDv7())).toBeNull();
      expect(await repository().find('not-a-uuid')).toBeNull();
      expect(await repository().lockVersion(randomUUIDv7())).toBeNull();
      expect(await repository().lockVersion('not-a-uuid')).toBeNull();
      expect(await repository().rehash(randomUUIDv7(), fakeHash('a'), fakeHash('b'))).toBe(false);
    });
  });
}
