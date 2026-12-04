import 'reflect-metadata';
import { randomUUIDv7 } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPostgres, type TestPostgres } from '../../../../../test/containers/preset.js';
import { createPrismaClient, type PrismaClient } from '../../../../platform/database/prisma-client.js';
import { DATABASE_ENV } from '../../../../platform/database/prisma.service.js';
import { USERS_FACADE, type UsersFacade } from '../../application/facade/users.facade.js';
import { HandleTakenError } from '../../domain/profile.js';
import { UsersModule } from '../../users.module.js';

/*
 * The `users` module on a clean PostgreSQL 18 (all migrations): the facade end to end, and the database's own
 * guarantees behind the domain rules — the CHECK constraints admit only canonical handles and NFC display names,
 * so handle uniqueness is case-insensitive even for a writer that bypassed the domain.
 */
let database: TestPostgres | undefined;
let observer: PrismaClient | undefined;
let moduleRef: TestingModule | undefined;

beforeAll(async () => {
  database = await startPostgres();
  observer = createPrismaClient({ connectionString: database.url });
  moduleRef = await Test.createTestingModule({ imports: [UsersModule] })
    .overrideProvider(DATABASE_ENV)
    .useValue({ DATABASE_URL: database.url })
    .compile();
  await moduleRef.init();
});

afterAll(async () => {
  try {
    await moduleRef?.close();
  } finally {
    try {
      await observer?.$disconnect();
    } finally {
      await database?.stop();
    }
  }
});

const facade = (): UsersFacade => moduleRef!.get(USERS_FACADE);

/** A raw insert of a profile for a fresh user, bypassing the domain: what the database alone accepts. */
async function rawProfile(handle: string, displayName = 'Test User'): Promise<void> {
  const id = randomUUIDv7();
  await observer!.$executeRaw`INSERT INTO users.users (id, email) VALUES (${id}::uuid, ${`${id}@example.test`})`;
  await observer!.$executeRaw`INSERT INTO users.profiles (user_id, handle, display_name) VALUES (${id}::uuid, ${handle}, ${displayName})`;
}

describe('users on PostgreSQL 18 — handle (P-6)', () => {
  it('stores the canonical handle; another letter case of it is taken', async () => {
    const account = await facade().create({ email: 'case@example.test', handle: 'Case_Test', displayName: 'Кейс' });
    expect(account.profile!.handle).toBe('case_test');
    await expect(facade().create({ email: 'case2@example.test', handle: 'CASE_TEST', displayName: 'Кейс' })).rejects.toBeInstanceOf(
      HandleTakenError,
    );
    const [row] = await observer!.$queryRaw<{ handle: string }[]>`SELECT handle FROM users.profiles WHERE user_id = ${account.id}::uuid`;
    expect(row!.handle).toBe('case_test');
  });

  it('a race for one handle in two letter cases: exactly one account is created, nothing of the other', async () => {
    const results = await Promise.allSettled([
      facade().create({ email: 'race1@example.test', handle: 'Race_Handle', displayName: 'Перший' }),
      facade().create({ email: 'race2@example.test', handle: 'race_HANDLE', displayName: 'Другий' }),
    ]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const [rejected] = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    expect(rejected!.reason).toBeInstanceOf(HandleTakenError);
    const [counts] = await observer!.$queryRaw<{ users: number }[]>`
      SELECT count(*)::int AS users FROM users.users WHERE email IN ('race1@example.test', 'race2@example.test')`;
    expect(counts!.users).toBe(1);
  });

  it.each([
    ['upper case', 'Anna'],
    ['Cyrillic', 'анна'],
    ['a leading digit', '1anna'],
    ['two underscores', 'an__na'],
    ['too short', 'ab'],
    ['too long', `a${'b'.repeat(30)}`],
  ])('the database itself refuses a non-canonical handle: %s', async (_case, handle) => {
    await expect(rawProfile(handle)).rejects.toThrow();
  });

  it('… while the same raw insert with a canonical handle and a valid name goes through (control)', async () => {
    await expect(rawProfile('raw_control')).resolves.toBeUndefined();
  });
});

describe('users on PostgreSQL 18 — display name and privacy of fields', () => {
  it('keeps a Ukrainian display name with emoji byte for byte', async () => {
    const account = await facade().create({ email: 'uk@example.test', handle: 'ukr_name', displayName: '  Ґанна   Їжакевич-Обʼєднана 🎧 ' });
    const [row] = await observer!.$queryRaw<{ name: string; nfc: boolean }[]>`
      SELECT display_name AS name, display_name IS NFC NORMALIZED AS nfc FROM users.profiles WHERE user_id = ${account.id}::uuid`;
    expect(row).toEqual({ name: 'Ґанна Їжакевич-Обʼєднана 🎧', nfc: true });
    expect((await facade().getPublicProfiles([account.id]))[0]!.displayName).toBe('Ґанна Їжакевич-Обʼєднана 🎧');
  });

  it('the database itself refuses a display name that is not NFC, padded or out of bounds', async () => {
    await expect(rawProfile('nfc_check', 'Андріи\u0306')).rejects.toThrow();
    await expect(rawProfile('pad_check', ' Анна ')).rejects.toThrow();
    await expect(rawProfile('short_check', 'А')).rejects.toThrow();
    await expect(rawProfile('nfc_control', 'Андрій')).resolves.toBeUndefined();
  });

  it('the public projection carries id, handle and display name only — nothing private', async () => {
    const account = await facade().create({ email: 'private.marker@example.test', handle: 'pub_only', displayName: 'Публічна' });
    const [profile] = await facade().getPublicProfiles([account.id]);
    expect(profile).toEqual({ id: account.id, handle: 'pub_only', displayName: 'Публічна' });
    expect(Object.keys(profile!).toSorted()).toEqual(['displayName', 'handle', 'id']);
    expect(JSON.stringify(profile)).not.toMatch(/private\.marker|example\.test|role|status|verified|friends/);
  });

  it('new accounts get a stored privacy row with the safe defaults', async () => {
    const account = await facade().create({ email: 'privacy@example.test', handle: 'privacy_row', displayName: 'Приватна' });
    const rows = await observer!.$queryRaw<{ m: string; i: string; p: string }[]>`
      SELECT who_can_message::text AS m, who_can_invite::text AS i, presence_visibility::text AS p
      FROM users.privacy WHERE user_id = ${account.id}::uuid`;
    expect(rows).toEqual([{ m: 'friends', i: 'friends', p: 'friends' }]);
  });
});
