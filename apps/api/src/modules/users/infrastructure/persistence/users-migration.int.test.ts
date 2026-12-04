import 'reflect-metadata';
import { randomUUIDv7 } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrateDeploy, migrationNames, startPostgres, type TestPostgres } from '../../../../../test/containers/preset.js';
import { createPrismaClient, type PrismaClient } from '../../../../platform/database/prisma-client.js';
import { DATABASE_ENV } from '../../../../platform/database/prisma.service.js';
import { USERS_FACADE, type UsersFacade } from '../../application/facade/users.facade.js';
import { UsersModule } from '../../users.module.js';

/*
 * The Stage 6.1 migration on data of Stage 5 (expand-only, ARCHITECTURE §5.5): a clean PostgreSQL 18 is brought
 * to the Stage 5.6 schema, gets users the way Stage 5 stored them, and is then upgraded with every later
 * migration — as a deployment would do it. Nothing of the existing rows may change and no public name may be
 * made up for them. The clean install is covered by test/containers/postgres-preset.int.test.ts.
 */
const STAGE_5_LAST_MIGRATION = '20261204000000_users_first_model';

const legacy = [
  { id: randomUUIDv7(), email: 'legacy.one@example.test', createdAt: new Date('2026-12-04T08:00:00.123Z') },
  { id: randomUUIDv7(), email: 'legacy.two@example.test', createdAt: new Date('2026-12-04T09:30:00.456Z') },
];

let database: TestPostgres | undefined;
let observer: PrismaClient | undefined;
let moduleRef: TestingModule | undefined;
let upgradeOutput = '';

beforeAll(async () => {
  database = await startPostgres({ migrate: false });
  await migrateDeploy(database, { upTo: STAGE_5_LAST_MIGRATION });
  observer = createPrismaClient({ connectionString: database.url });
  for (const { id, email, createdAt } of legacy) {
    await observer.$executeRaw`INSERT INTO users.users (id, email, created_at) VALUES (${id}::uuid, ${email}, ${createdAt})`;
  }
  upgradeOutput = await migrateDeploy(database);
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

describe('users migration 20261204100000_users_account_profile — upgrade from Stage 5 data', () => {
  it('applied exactly the migrations after Stage 5 on top of it', async () => {
    const later = (await migrationNames()).filter((name) => name > STAGE_5_LAST_MIGRATION);
    expect(later).toContain('20261204100000_users_account_profile');
    for (const name of later) expect(upgradeOutput).toContain(name);
    const rows = await observer!.$queryRaw<{ name: string }[]>`
      SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY 1`;
    expect(rows.map(({ name }) => name)).toEqual(await migrationNames());
    expect(await migrateDeploy(database!)).toContain('No pending migrations to apply');
  });

  it('kept every existing row as it was and gave it the defaults: user, active, unverified', async () => {
    const rows = await observer!.$queryRaw<{ id: string; email: string; createdAt: Date; role: string; status: string; verifiedAt: Date | null }[]>`
      SELECT id::text AS id, email, created_at AS "createdAt", role::text AS role, status::text AS status,
             email_verified_at AS "verifiedAt"
      FROM users.users ORDER BY created_at`;
    expect(rows).toEqual(legacy.map((user) => ({ ...user, role: 'user', status: 'active', verifiedAt: null })));
  });

  it('made up no profile or privacy row for existing users', async () => {
    const [counts] = await observer!.$queryRaw<{ profiles: number; privacy: number }[]>`
      SELECT (SELECT count(*)::int FROM users.profiles) AS profiles, (SELECT count(*)::int FROM users.privacy) AS privacy`;
    expect(counts).toEqual({ profiles: 0, privacy: 0 });
  });

  it('UsersFacade: existing users have no public profile and the safe default privacy', async () => {
    const [first] = legacy;
    expect(await facade().getById(first!.id)).toEqual({
      id: first!.id,
      email: first!.email,
      role: 'user',
      status: 'active',
      emailVerified: false,
      createdAt: first!.createdAt,
      profile: null,
    });
    expect(await facade().getPublicProfiles(legacy.map(({ id }) => id))).toEqual([]);
    expect(await facade().getPrivacy(first!.id)).toEqual({ whoCanMessage: 'friends', whoCanInvite: 'friends', presenceVisibility: 'friends' });
  });

  it('new accounts work next to the old ones; an old e-mail stays taken', async () => {
    const account = await facade().create({ email: 'new.one@example.test', handle: 'New_One', displayName: 'Нова Людина' });
    expect(account.profile).toEqual({ handle: 'new_one', displayName: 'Нова Людина' });
    await expect(facade().create({ email: 'LEGACY.ONE@example.test', handle: 'other', displayName: 'Інша' })).rejects.toMatchObject({
      code: 'USERS_EMAIL_ALREADY_REGISTERED',
    });
  });
});
