import 'reflect-metadata';
import { Inject, Injectable, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { Propagation, TransactionHost } from '@nestjs-cls/transactional';
import { afterEach, describe, expect, it } from 'vitest';
import { PrismaService, DATABASE_ENV, PRISMA_CLIENT } from '../src/platform/database/prisma.service.js';
import { PrismaUnitOfWork } from '../src/platform/database/prisma-unit-of-work.js';
import { TransactionalPrisma, type PrismaTransactionHost } from '../src/platform/database/transactional-prisma.js';
import { UnitOfWorkModule } from '../src/platform/database/unit-of-work.module.js';
import { UNIT_OF_WORK, UnitOfWorkClosedError, UnitOfWorkRollbackError, type UnitOfWork } from '../src/shared/unit-of-work.js';

/*
 * Semantics and wiring of the UnitOfWork with a recording stand-in for PrismaClient.$transaction (no
 * database). The same behaviour against a real PostgreSQL 18 — real writes, commit, rollback, isolation —
 * is proven in test/db/unit-of-work.db.test.ts.
 */
const UNREACHABLE_ENV = { DATABASE_URL: 'postgresql://riftroom:unused@127.0.0.1:1/riftroom' };

interface FakeTx {
  readonly id: number;
}

function recordingClient() {
  const events: string[] = [];
  let next = 0;
  return {
    events,
    client: {
      async $transaction<R>(fn: (tx: FakeTx) => Promise<R>): Promise<R> {
        const tx = { id: (next += 1) };
        events.push(`begin ${tx.id}`);
        try {
          const result = await fn(tx);
          events.push(`commit ${tx.id}`);
          return result;
        } catch (error) {
          events.push(`rollback ${tx.id}`);
          throw error;
        }
      },
    },
  };
}

/** Stands in for a use case (application layer): it sees only the ORM-neutral port. */
@Injectable()
class UseCase {
  constructor(@Inject(UNIT_OF_WORK) readonly uow: UnitOfWork) {}
}
/** Stands in for a repository (a module's infrastructure). */
@Injectable()
class Repository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  client(): unknown {
    return this.prisma.client;
  }
}
@Module({ imports: [UnitOfWorkModule], providers: [UseCase, Repository] })
class FeatureModule {}
@Module({ imports: [UnitOfWorkModule] })
class OtherFeatureModule {}

let moduleRef: TestingModule | undefined;

afterEach(async () => {
  await moduleRef?.close();
  moduleRef = undefined;
});

async function setUp() {
  const fake = recordingClient();
  moduleRef = await Test.createTestingModule({ imports: [FeatureModule, OtherFeatureModule] })
    .overrideProvider(DATABASE_ENV)
    .useValue(UNREACHABLE_ENV)
    .overrideProvider(PRISMA_CLIENT)
    .useValue(fake.client)
    .compile();
  await moduleRef.init();
  return { ...fake, uow: moduleRef.get(UseCase).uow, repository: moduleRef.get(Repository), txHost: moduleRef.get<PrismaTransactionHost>(TransactionHost) };
}

/** A promise with its resolve function, to interleave concurrent units of work deterministically. */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

describe('UnitOfWorkModule (Nest DI)', () => {
  it('provides the port backed by PrismaUnitOfWork, one instance for every importing module', async () => {
    const { uow } = await setUp();
    expect(uow).toBeInstanceOf(PrismaUnitOfWork);
    expect(moduleRef!.select(OtherFeatureModule).get(UNIT_OF_WORK)).toBe(uow);
  });

  it('runs on the one Nest-managed PrismaClient: outside a unit of work repositories get exactly that client', async () => {
    moduleRef = await Test.createTestingModule({ imports: [FeatureModule] }).overrideProvider(DATABASE_ENV).useValue(UNREACHABLE_ENV).compile();
    await moduleRef.init();
    const prisma = moduleRef.get(PrismaService);
    expect(moduleRef.get(PRISMA_CLIENT)).toBe(prisma.client);
    expect(moduleRef.get(Repository).client()).toBe(prisma.client);
  });
});

describe('UnitOfWork.run', () => {
  it('commits once: every operation inside uses the transaction client, never the regular one', async () => {
    const { uow, repository, events } = await setUp();
    const seen = await uow.run(async () => {
      const first = repository.client();
      await Promise.resolve();
      return [first, repository.client()];
    });
    expect(seen[0]).toEqual({ id: 1 });
    expect(seen[1]).toBe(seen[0]);
    expect(events).toEqual(['begin 1', 'commit 1']);
  });

  it('a failure rolls back and passes the same error on', async () => {
    const { uow, events } = await setUp();
    const failure = new Error('second write failed');
    await expect(uow.run(async () => Promise.reject(failure))).rejects.toBe(failure);
    expect(events).toEqual(['begin 1', 'rollback 1']);
  });

  it('a nested run joins the outer transaction; only the outer one commits', async () => {
    const { uow, repository, events } = await setUp();
    const [outer, inner] = await uow.run(async () => [repository.client(), await uow.run(async () => repository.client())]);
    expect(inner).toBe(outer);
    expect(events).toEqual(['begin 1', 'commit 1']);
  });

  it('a nested failure that the caller catches still rolls the whole unit of work back (no partial commit)', async () => {
    const { uow, events } = await setUp();
    const nested = new Error('nested failure');
    const error = await uow
      .run(async () => {
        await uow.run(async () => Promise.reject(nested)).catch(() => undefined);
        return 'outer finished normally';
      })
      .catch((rejection: unknown) => rejection);
    expect(error).toBeInstanceOf(UnitOfWorkRollbackError);
    expect((error as UnitOfWorkRollbackError).cause).toBe(nested);
    expect(events).toEqual(['begin 1', 'rollback 1']);
  });

  it('a nested failure that is not caught rejects the outer run with that same error', async () => {
    const { uow, events } = await setUp();
    const nested = new Error('nested failure');
    await expect(uow.run(async () => uow.run(async () => Promise.reject(nested)))).rejects.toBe(nested);
    expect(events).toEqual(['begin 1', 'rollback 1']);
  });

  it('concurrent units of work are separate transactions, each seeing only its own', async () => {
    const { uow, repository, events } = await setUp();
    const bothStarted = deferred();
    let started = 0;
    const work = async () => {
      const before = repository.client();
      started += 1;
      if (started === 2) bothStarted.resolve();
      await bothStarted.promise;
      return [before, repository.client()];
    };
    const [a, b] = await Promise.all([uow.run(work), uow.run(work)]);
    expect(a[0]).toBe(a[1]);
    expect(b[0]).toBe(b[1]);
    expect(a[0]).not.toBe(b[0]);
    expect(events.filter((event) => event.startsWith('begin'))).toHaveLength(2);
    expect(events.filter((event) => event.startsWith('commit'))).toHaveLength(2);
  });

  it('work that outlives its unit of work fails instead of falling back to the regular client', async () => {
    const { uow, repository } = await setUp();
    const later = deferred();
    let escaped: Promise<unknown> | undefined;
    await uow.run(async () => {
      escaped = later.promise.then(() => repository.client());
      escaped.catch(() => undefined);
    });
    later.resolve();
    await expect(escaped).rejects.toBeInstanceOf(UnitOfWorkClosedError);

    const lateRun = deferred();
    let escapedRun: Promise<unknown> | undefined;
    await uow.run(async () => {
      escapedRun = lateRun.promise.then(() => uow.run(async () => 'too late'));
      escapedRun.catch(() => undefined);
    });
    lateRun.resolve();
    await expect(escapedRun).rejects.toBeInstanceOf(UnitOfWorkClosedError);
  });

  it('a transaction suspended under the unit of work is an error, not a silent switch to the regular client', async () => {
    const { uow, repository, txHost } = await setUp();
    await expect(uow.run(async () => txHost.withTransaction(Propagation.NotSupported, async () => repository.client()))).rejects.toThrow(
      'The active transaction does not belong to the current unit of work',
    );
  });

  it('runs one after another in the same async function are independent transactions', async () => {
    const { uow, events } = await setUp();
    await uow.run(async () => undefined);
    await uow.run(async () => undefined);
    expect(events).toEqual(['begin 1', 'commit 1', 'begin 2', 'commit 2']);
  });
});
