import { randomUUIDv7 } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { UsersFacadeService } from '../application/facade/users-facade.service.js';
import { MAX_PUBLIC_PROFILES, TooManyProfilesRequestedError, type UsersFacade } from '../application/facade/users.facade.js';
import { DEFAULT_PRIVACY } from '../domain/privacy.js';
import { HandleTakenError, InvalidDisplayNameError, InvalidHandleError } from '../domain/profile.js';
import { EmailAlreadyRegisteredError, InvalidEmailError, normalizeEmail } from '../domain/user.js';
import { InMemoryUserRepository } from './in-memory-user.repository.js';

/** Keys of the public projection — exactly these, nothing private (tests below compare with toEqual). */
const PUBLIC_KEYS = ['displayName', 'handle', 'id'];

let repository: InMemoryUserRepository;
let facade: UsersFacade;
const ids = { next: () => randomUUIDv7() };

beforeEach(() => {
  repository = new InMemoryUserRepository();
  facade = new UsersFacadeService(repository, ids);
});

describe('UsersFacade.create', () => {
  it('creates an active, unverified account with the normalised e-mail, handle and display name', async () => {
    const account = await facade.create({ email: ' Ann@Example.TEST ', handle: 'Ann_K', displayName: '  Анна   К. ' });

    expect(account).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      email: 'ann@example.test',
      role: 'user',
      status: 'active',
      emailVerified: false,
      createdAt: expect.any(Date),
      profile: { handle: 'ann_k', displayName: 'Анна К.' },
    });
    expect(await facade.getPrivacy(account.id)).toEqual(DEFAULT_PRIVACY);
  });

  it.each([
    ['e-mail', { email: 'not-an-email', handle: 'anna', displayName: 'Анна' }, InvalidEmailError],
    ['handle', { email: 'a@example.test', handle: 'Анна', displayName: 'Анна' }, InvalidHandleError],
    ['display name', { email: 'a@example.test', handle: 'anna', displayName: 'A\u202E' }, InvalidDisplayNameError],
  ])('rejects an invalid %s and stores nothing', async (_field, input, error) => {
    await expect(facade.create(input)).rejects.toBeInstanceOf(error);
    expect(await repository.findByEmail(normalizeEmail('a@example.test'))).toBeNull();
  });

  it('refuses a taken e-mail or a handle taken in another letter case', async () => {
    await facade.create({ email: 'ann@example.test', handle: 'ann_k', displayName: 'Анна' });

    await expect(facade.create({ email: 'ANN@example.test', handle: 'other', displayName: 'Інша' })).rejects.toBeInstanceOf(
      EmailAlreadyRegisteredError,
    );
    await expect(facade.create({ email: 'other@example.test', handle: 'ANN_K', displayName: 'Інша' })).rejects.toBeInstanceOf(
      HandleTakenError,
    );
  });
});

describe('UsersFacade — registration helpers (Stage 6.3)', () => {
  it('normalizeNewAccount returns the canonical fields create would store, and stores nothing', async () => {
    expect(facade.normalizeNewAccount({ email: ' Ann@Example.TEST ', handle: 'Ann_K', displayName: '  Анна   К. ' })).toEqual({
      email: 'ann@example.test',
      handle: 'ann_k',
      displayName: 'Анна К.',
    });
    expect(await facade.getByEmail('ann@example.test')).toBeNull();
  });

  it.each([
    ['e-mail first', { email: 'bad', handle: 'Анна', displayName: 'A\u202E' }, InvalidEmailError],
    ['then the handle', { email: 'a@example.test', handle: 'Анна', displayName: 'A\u202E' }, InvalidHandleError],
    ['then the display name', { email: 'a@example.test', handle: 'anna', displayName: 'A\u202E' }, InvalidDisplayNameError],
  ])('normalizeNewAccount checks the %s', (_order, input, error) => {
    expect(() => facade.normalizeNewAccount(input)).toThrow(error);
  });

  it('canonicalEmail and getByEmail: any letter case; null for a malformed or unknown address', async () => {
    const account = await facade.create({ email: 'ann@example.test', handle: 'ann_k', displayName: 'Анна' });

    expect(facade.canonicalEmail(' ANN@Example.test ')).toBe('ann@example.test');
    expect(facade.canonicalEmail('not an address')).toBeNull();
    expect(await facade.getByEmail(' ANN@Example.test ')).toEqual(account);
    expect(await facade.getByEmail('not an address')).toBeNull();
    expect(await facade.getByEmail('other@example.test')).toBeNull();
  });

  it('isHandleAvailable: case-insensitive; an invalid handle is an error, not an answer', async () => {
    await facade.create({ email: 'ann@example.test', handle: 'ann_k', displayName: 'Анна' });

    expect(await facade.isHandleAvailable('ANN_K')).toBe(false);
    expect(await facade.isHandleAvailable('ann_l')).toBe(true);
    await expect(facade.isHandleAvailable('Анна')).rejects.toBeInstanceOf(InvalidHandleError);
  });

  it('markEmailVerified marks once and keeps the first time; unknown ids are not marked', async () => {
    const { id } = await facade.create({ email: 'ann@example.test', handle: 'ann_k', displayName: 'Анна' });
    const first = new Date('2026-12-04T10:00:00.000Z');

    expect(await facade.markEmailVerified(id, first)).toBe(true);
    expect(await facade.markEmailVerified(id, new Date('2026-12-05T10:00:00.000Z'))).toBe(false);
    expect((await facade.getById(id))!.emailVerified).toBe(true);
    expect((await repository.findById(id))!.emailVerifiedAt).toEqual(first);
    expect(await facade.markEmailVerified(randomUUIDv7(), first)).toBe(false);
  });
});

describe('UsersFacade.getPublicProfiles — the public projection', () => {
  it('returns exactly id, handle and display name — no e-mail, role, status, verification or privacy', async () => {
    const account = await facade.create({ email: 'private-marker@example.test', handle: 'anna', displayName: 'Анна' });

    const [profile] = await facade.getPublicProfiles([account.id]);

    expect(profile).toEqual({ id: account.id, handle: 'anna', displayName: 'Анна' });
    expect(Object.keys(profile!).toSorted()).toEqual(PUBLIC_KEYS);
    const serialised = JSON.stringify(profile);
    for (const secret of ['private-marker', 'example.test', 'email', 'role', 'status', 'verified', 'privacy', 'friends']) {
      expect(serialised).not.toContain(secret);
    }
  });

  it('keeps the order of the request, drops duplicates, unknown ids and users without a profile', async () => {
    const a = await facade.create({ email: 'a@example.test', handle: 'aaa', displayName: 'Аа' });
    const b = await facade.create({ email: 'b@example.test', handle: 'bbb', displayName: 'Бб' });
    const legacy = repository.seedWithoutProfile(randomUUIDv7(), normalizeEmail('legacy@example.test'));

    const profiles = await facade.getPublicProfiles([b.id, legacy.id, randomUUIDv7(), a.id, b.id, 'not-a-uuid']);

    expect(profiles.map(({ handle }) => handle)).toEqual(['bbb', 'aaa']);
    expect(await facade.getPublicProfiles([])).toEqual([]);
  });

  it(`accepts at most ${MAX_PUBLIC_PROFILES} distinct ids (SECURITY §6)`, async () => {
    const many = Array.from({ length: MAX_PUBLIC_PROFILES }, () => randomUUIDv7());
    await expect(facade.getPublicProfiles([...many, ...many])).resolves.toEqual([]);
    await expect(facade.getPublicProfiles([...many, randomUUIDv7()])).rejects.toBeInstanceOf(TooManyProfilesRequestedError);
  });
});

describe('UsersFacade.getById / getPrivacy', () => {
  it('an account from Stage 5 keeps its data, gets no made-up profile and has the safe default privacy', async () => {
    const legacy = repository.seedWithoutProfile(randomUUIDv7(), normalizeEmail('legacy@example.test'));

    expect(await facade.getById(legacy.id)).toEqual({
      id: legacy.id,
      email: 'legacy@example.test',
      role: 'user',
      status: 'active',
      emailVerified: false,
      createdAt: legacy.createdAt,
      profile: null,
    });
    expect(await facade.getPrivacy(legacy.id)).toEqual({ whoCanMessage: 'friends', whoCanInvite: 'friends', presenceVisibility: 'friends' });
  });

  it('returns null for an unknown or malformed id', async () => {
    expect(await facade.getById(randomUUIDv7())).toBeNull();
    expect(await facade.getById('not-a-uuid')).toBeNull();
    expect(await facade.getPrivacy(randomUUIDv7())).toBeNull();
  });

  it('getPrivacy returns a fresh plain object: callers cannot change the defaults', async () => {
    const { id } = await facade.create({ email: 'p@example.test', handle: 'ppp', displayName: 'Пп' });
    const privacy = (await facade.getPrivacy(id)) as { whoCanMessage: string };
    privacy.whoCanMessage = 'everyone';
    expect(DEFAULT_PRIVACY.whoCanMessage).toBe('friends');
    expect((await facade.getPrivacy(id))!.whoCanMessage).toBe('friends');
  });
});
