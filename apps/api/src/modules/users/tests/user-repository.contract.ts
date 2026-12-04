import { randomUUIDv7 } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EmailAlreadyRegisteredError, normalizeEmail, type Email } from '../domain/user.js';
import type { UserRepository } from '../application/ports/user-repository.port.js';

const freshEmail = (): Email => normalizeEmail(`user-${randomUUIDv7()}@example.test`);

/**
 * The contract of the UserRepository port (L7): every adapter runs this same suite — the in-memory one in
 * the unit tests, PrismaUserRepository against a real PostgreSQL in the container tests. Every test uses
 * its own fresh ids and addresses, so the suite needs no cleanup between tests.
 */
export function describeUserRepositoryContract(adapter: string, repository: () => UserRepository): void {
  describe(`UserRepository contract — ${adapter}`, () => {
    it('stores a new user and returns it with the time it was stored', async () => {
      const before = Date.now();
      const id = randomUUIDv7();
      const email = freshEmail();

      const user = await repository().add({ id, email });

      expect(user).toEqual({ id, email, createdAt: expect.any(Date) });
      // Database and test share the host clock; the margin covers rounding to milliseconds.
      expect(user.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1_000);
      expect(user.createdAt.getTime()).toBeLessThanOrEqual(Date.now() + 1_000);
    });

    it('finds a stored user by id and by e-mail', async () => {
      const stored = await repository().add({ id: randomUUIDv7(), email: freshEmail() });

      expect(await repository().findById(stored.id)).toEqual(stored);
      expect(await repository().findByEmail(stored.email)).toEqual(stored);
    });

    it('finds nothing for an unknown id, a malformed id or an unknown e-mail', async () => {
      expect(await repository().findById(randomUUIDv7())).toBeNull();
      expect(await repository().findById('not-a-uuid')).toBeNull();
      expect(await repository().findByEmail(freshEmail())).toBeNull();
    });

    it('refuses a second user with the same e-mail, however it was typed, and keeps the first', async () => {
      const local = `user-${randomUUIDv7()}`;
      const first = await repository().add({ id: randomUUIDv7(), email: normalizeEmail(`${local}@example.test`) });
      const sameAddress = normalizeEmail(`  ${local.toUpperCase()}@Example.TEST `);
      const secondId = randomUUIDv7();

      await expect(repository().add({ id: secondId, email: sameAddress })).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);

      expect(await repository().findByEmail(sameAddress)).toEqual(first);
      expect(await repository().findById(secondId)).toBeNull();
    });
  });
}
