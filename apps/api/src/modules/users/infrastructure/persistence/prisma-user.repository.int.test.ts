import 'reflect-metadata';
import { randomUUIDv7 } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPostgres, type TestPostgres } from '../../../../../test/containers/preset.js';
import { createPrismaClient, type PrismaClient } from '../../../../platform/database/prisma-client.js';
import { DATABASE_ENV } from '../../../../platform/database/prisma.service.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../../shared/unit-of-work.js';
import { USER_REPOSITORY, type UserRepository } from '../../application/ports/user-repository.port.js';
import { normalizeDisplayName, normalizeHandle } from '../../domain/profile.js';
import { EmailAlreadyRegisteredError, normalizeEmail } from '../../domain/user.js';
import { describeUserRepositoryContract } from '../../tests/user-repository.contract.js';
import { UsersPersistenceModule } from '../users-persistence.module.js';

/*
 * PrismaUserRepository against a real, clean PostgreSQL 18 (Testcontainers, `npm run test:containers`):
 * a throw-away container for this file, all migrations applied from zero, removed in afterAll. Wired
 * exactly as in the application — UsersPersistenceModule over UnitOfWorkModule / DatabaseModule — except
 * that DatabaseModule reads the container's URL instead of the environment: DATABASE_URL is never used.
 */
let database: TestPostgres | undefined;
let moduleRef: TestingModule | undefined;
// Its own client and pool: sees only what has been committed.
let observer: PrismaClient | undefined;

beforeAll(async () => {
  database = await startPostgres();
  moduleRef = await Test.createTestingModule({ imports: [UsersPersistenceModule] })
    .overrideProvider(DATABASE_ENV)
    .useValue({ DATABASE_URL: database.url })
    .compile();
  await moduleRef.init();
  observer = createPrismaClient({ connectionString: database.url });
});

afterAll(async () => {
  // Each step runs even if the one before fails; the container goes last and always.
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

const repository = (): UserRepository => moduleRef!.get(USER_REPOSITORY);
const unitOfWork = (): UnitOfWork => moduleRef!.get(UNIT_OF_WORK, { strict: false });
const freshEmail = () => normalizeEmail(`user-${randomUUIDv7()}@example.test`);
const freshProfile = () => ({
  handle: normalizeHandle(`u${randomUUIDv7().replaceAll('-', '').slice(-20)}`),
  displayName: normalizeDisplayName('Test User'),
});

describeUserRepositoryContract('Prisma on PostgreSQL 18', repository);

describe('PrismaUserRepository on PostgreSQL 18', () => {
  it('writes exactly one row into users.users, with the canonical e-mail and a timestamptz', async () => {
    const user = await repository().add({ id: randomUUIDv7(), email: normalizeEmail(' Row.Check@Example.TEST '), profile: freshProfile() });

    const rows = await observer!.$queryRaw<{ id: string; email: string; createdAt: Date; type: string }[]>`
      SELECT id::text AS id, email, created_at AS "createdAt", pg_typeof(created_at)::text AS type
      FROM users.users WHERE id = ${user.id}::uuid`;
    expect(rows).toEqual([{ id: user.id, email: 'row.check@example.test', createdAt: user.createdAt, type: 'timestamp with time zone' }]);
  });

  it('takes part in a unit of work: a failed one leaves no user behind, a committed one is visible to others', async () => {
    const rolledBack = randomUUIDv7();
    await expect(
      unitOfWork().run(async () => {
        await repository().add({ id: rolledBack, email: freshEmail(), profile: freshProfile() });
        expect(await repository().findById(rolledBack)).not.toBeNull();
        throw new Error('abort');
      }),
    ).rejects.toThrow('abort');
    expect(await repository().findById(rolledBack)).toBeNull();

    const committed = randomUUIDv7();
    await unitOfWork().run(() => repository().add({ id: committed, email: freshEmail(), profile: freshProfile() }));
    const [row] = await observer!.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM users.users WHERE id = ${committed}::uuid`;
    expect(row!.count).toBe(1);
  });

  it('lets the database decide a race for one e-mail: exactly one user is stored', async () => {
    const email = freshEmail();
    const results = await Promise.allSettled([
      repository().add({ id: randomUUIDv7(), email, profile: freshProfile() }),
      repository().add({ id: randomUUIDv7(), email, profile: freshProfile() }),
    ]);

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const [rejected] = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    expect(rejected!.reason).toBeInstanceOf(EmailAlreadyRegisteredError);
    const [row] = await observer!.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM users.users WHERE email = ${email}`;
    expect(row!.count).toBe(1);
  });

  it('does not mistake a clash of ids (a bug, not a taken e-mail) for EmailAlreadyRegisteredError', async () => {
    const id = randomUUIDv7();
    await repository().add({ id, email: freshEmail(), profile: freshProfile() });

    const error: unknown = await repository()
      .add({ id, email: freshEmail(), profile: freshProfile() })
      .then(() => undefined, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('works on the container only: no DATABASE_URL from the environment, the URL is the one the preset built', () => {
    // vitest.containers.config.ts removes DATABASE_URL before the workers start (CI sets a decoy).
    expect(process.env.DATABASE_URL).toBeUndefined();
    expect(new URL(database!.url).port).toBe(String(database!.port));
  });
});
