import { randomUUIDv7 } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PRIVACY } from '../domain/privacy.js';
import { HandleTakenError, normalizeDisplayName, normalizeHandle, type Profile } from '../domain/profile.js';
import { EmailAlreadyRegisteredError, normalizeEmail, type Email, type NewUser } from '../domain/user.js';
import type { UserRepository } from '../application/ports/user-repository.port.js';

const freshEmail = (): Email => normalizeEmail(`user-${randomUUIDv7()}@example.test`);
/** A unique handle: `u` + the last 20 hex digits of a UUIDv7 (mostly random bits). */
const freshHandleText = (): string => `u${randomUUIDv7().replaceAll('-', '').slice(-20)}`;
const freshProfile = (displayName = 'Test User'): Profile => ({
  handle: normalizeHandle(freshHandleText()),
  displayName: normalizeDisplayName(displayName),
});
const freshUser = (): NewUser => ({ id: randomUUIDv7(), email: freshEmail(), profile: freshProfile() });

/**
 * The contract of the UserRepository port (L7): every adapter runs this same suite — the in-memory one in
 * the unit tests, PrismaUserRepository against a real PostgreSQL in the container tests. Every test uses
 * its own fresh ids, addresses and handles, so the suite needs no cleanup between tests.
 */
export function describeUserRepositoryContract(adapter: string, repository: () => UserRepository): void {
  describe(`UserRepository contract — ${adapter}`, () => {
    it('stores a new account: active, unverified `user` with its profile, the default privacy and the time it was stored', async () => {
      const before = Date.now();
      const user = freshUser();

      const stored = await repository().add(user);

      expect(stored).toEqual({
        id: user.id,
        email: user.email,
        role: 'user',
        status: 'active',
        emailVerifiedAt: null,
        createdAt: expect.any(Date),
        profile: user.profile,
        privacy: DEFAULT_PRIVACY,
      });
      // Database and test share the host clock; the margin covers rounding to milliseconds.
      expect(stored.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1_000);
      expect(stored.createdAt.getTime()).toBeLessThanOrEqual(Date.now() + 1_000);
    });

    it('finds a stored account by id, by e-mail and by handle', async () => {
      const stored = await repository().add(freshUser());

      expect(await repository().findById(stored.id)).toEqual(stored);
      expect(await repository().findByEmail(stored.email)).toEqual(stored);
      expect(await repository().findByHandle(stored.profile!.handle)).toEqual(stored);
    });

    it('finds nothing for an unknown id, a malformed id, an unknown e-mail or an unknown handle', async () => {
      expect(await repository().findById(randomUUIDv7())).toBeNull();
      expect(await repository().findById('not-a-uuid')).toBeNull();
      expect(await repository().findByEmail(freshEmail())).toBeNull();
      expect(await repository().findByHandle(normalizeHandle(freshHandleText()))).toBeNull();
    });

    it('refuses a second user with the same e-mail, however it was typed, and stores nothing of it', async () => {
      const local = `user-${randomUUIDv7()}`;
      const first = await repository().add({ ...freshUser(), email: normalizeEmail(`${local}@example.test`) });
      const second = { ...freshUser(), email: normalizeEmail(`  ${local.toUpperCase()}@Example.TEST `) };

      await expect(repository().add(second)).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);

      expect(await repository().findByEmail(second.email)).toEqual(first);
      expect(await repository().findById(second.id)).toBeNull();
      expect(await repository().findByHandle(second.profile.handle)).toBeNull();
    });

    it('refuses a second user with the same handle in any letter case, and stores nothing of it', async () => {
      const text = freshHandleText();
      const first = await repository().add({ ...freshUser(), profile: { ...freshProfile(), handle: normalizeHandle(text) } });
      const second = { ...freshUser(), profile: { ...freshProfile(), handle: normalizeHandle(` ${text.toUpperCase()} `) } };

      await expect(repository().add(second)).rejects.toBeInstanceOf(HandleTakenError);

      expect(await repository().findByHandle(second.profile.handle)).toEqual(first);
      expect(await repository().findById(second.id)).toBeNull();
      expect(await repository().findByEmail(second.email)).toBeNull();
    });

    it('keeps a Unicode display name exactly as normalised: Ukrainian letters, apostrophe, emoji', async () => {
      const displayName = normalizeDisplayName('  Ґанна   Їжакевич-Обʼєднана 🎧 ');
      const stored = await repository().add({ ...freshUser(), profile: { ...freshProfile(), displayName } });

      expect(stored.profile!.displayName).toBe('Ґанна Їжакевич-Обʼєднана 🎧');
      expect((await repository().findById(stored.id))!.profile!.displayName).toBe(displayName);
    });

    it('marks the e-mail verified once: the first time stays, a second call and unknown or malformed ids change nothing', async () => {
      const stored = await repository().add(freshUser());
      const first = new Date('2026-12-04T10:00:00.000Z');

      expect(await repository().markEmailVerified(stored.id, first)).toBe(true);
      expect(await repository().markEmailVerified(stored.id, new Date('2026-12-05T10:00:00.000Z'))).toBe(false);
      expect(await repository().findById(stored.id)).toEqual({ ...stored, emailVerifiedAt: first });
      expect(await repository().markEmailVerified(randomUUIDv7(), first)).toBe(false);
      expect(await repository().markEmailVerified('not-a-uuid', first)).toBe(false);
    });

    it('returns only the public profile for the requested ids, skipping unknown and malformed ids', async () => {
      const [a, b] = [await repository().add(freshUser()), await repository().add(freshUser())];

      const found = await repository().findProfiles([a.id, randomUUIDv7(), 'not-a-uuid', b.id]);

      expect(found.toSorted((x, y) => x.id.localeCompare(y.id))).toEqual(
        [
          { id: a.id, profile: a.profile },
          { id: b.id, profile: b.profile },
        ].toSorted((x, y) => x.id.localeCompare(y.id)),
      );
      for (const entry of found) expect(Object.keys(entry).toSorted()).toEqual(['id', 'profile']);
      expect(await repository().findProfiles([])).toEqual([]);
    });
  });
}
