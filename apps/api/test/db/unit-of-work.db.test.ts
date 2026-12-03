import 'reflect-metadata';
import { Inject, Injectable, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadDatabaseConfig } from '../../src/platform/config/database-config.js';
import { createPrismaClient } from '../../src/platform/database/prisma-client.js';
import { PrismaService } from '../../src/platform/database/prisma.service.js';
import { TransactionalPrisma } from '../../src/platform/database/transactional-prisma.js';
import { UnitOfWorkModule } from '../../src/platform/database/unit-of-work.module.js';
import { UNIT_OF_WORK, UnitOfWorkClosedError, UnitOfWorkRollbackError, type UnitOfWork } from '../../src/shared/unit-of-work.js';

/*
 * UnitOfWork against a real PostgreSQL 18 ("Database (Prisma)" workflow): real rows, real commits and
 * rollbacks, concurrent transactions. The table lives in a test-only schema that this file creates and
 * drops — no production model, no migration; it is not among the schemas of prisma/schema, and the
 * workflow re-runs the drift check after the tests.
 */
const TEST_SCHEMA = 'riftroom_test_uow';

interface Backend {
  txid: string;
  pid: number;
}

/** Stands in for a module's repository (infrastructure): always queries through TransactionalPrisma. */
@Injectable()
class EntryRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async insert(id: string): Promise<void> {
    await this.prisma.client.$executeRaw`INSERT INTO riftroom_test_uow.entries (id, txid, pid) VALUES (${id}, txid_current(), pg_backend_pid())`;
  }

  async ids(): Promise<string[]> {
    const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`SELECT id FROM riftroom_test_uow.entries ORDER BY id`;
    return rows.map(({ id }) => id);
  }

  async backend(): Promise<Backend> {
    const [row] = await this.prisma.client.$queryRaw<Backend[]>`SELECT txid_current()::text AS txid, pg_backend_pid() AS pid`;
    return row!;
  }
}

/** Stands in for a use case (application): sees only the ORM-neutral port. */
@Injectable()
class UseCases {
  constructor(@Inject(UNIT_OF_WORK) readonly uow: UnitOfWork) {}
}

@Module({ imports: [UnitOfWorkModule], providers: [EntryRepository, UseCases] })
class ProbeModule {}

// Independent client with its own pool: sees only what is committed.
const observer = createPrismaClient(loadDatabaseConfig(process.env));
let moduleRef: TestingModule;
let uow: UnitOfWork;
let entries: EntryRepository;

async function committed(): Promise<{ id: string; txid: string; pid: number }[]> {
  return observer.$queryRaw`SELECT id, txid::text AS txid, pid FROM riftroom_test_uow.entries ORDER BY id`;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

beforeAll(async () => {
  await observer.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${TEST_SCHEMA} CASCADE`);
  await observer.$executeRawUnsafe(`CREATE SCHEMA ${TEST_SCHEMA}`);
  await observer.$executeRawUnsafe(`CREATE TABLE ${TEST_SCHEMA}.entries (id text PRIMARY KEY, txid bigint NOT NULL, pid integer NOT NULL)`);
  moduleRef = await Test.createTestingModule({ imports: [ProbeModule] }).compile();
  await moduleRef.init();
  uow = moduleRef.get(UseCases).uow;
  entries = moduleRef.get(EntryRepository);
});

beforeEach(async () => {
  await observer.$executeRawUnsafe(`TRUNCATE ${TEST_SCHEMA}.entries`);
});

afterAll(async () => {
  await moduleRef?.close();
  await observer.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${TEST_SCHEMA} CASCADE`);
  await observer.$disconnect();
});

describe('UnitOfWork on PostgreSQL 18 (real writes)', () => {
  it('two writes commit together, in one transaction on one connection; nothing is visible before the commit', async () => {
    await uow.run(async () => {
      await entries.insert('a');
      await entries.insert('b');
      expect(await entries.ids()).toEqual(['a', 'b']); // own writes, inside the transaction
      expect(await committed()).toEqual([]); // not yet committed for anybody else
    });
    const rows = await committed();
    expect(rows.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(rows[1]!.txid).toBe(rows[0]!.txid);
    expect(rows[1]!.pid).toBe(rows[0]!.pid);
  });

  it('a failing second write (unique violation) rolls the first one back', async () => {
    await expect(
      uow.run(async () => {
        await entries.insert('a');
        await entries.insert('a');
      }),
    ).rejects.toThrow();
    expect(await committed()).toEqual([]);
  });

  it('an error after both writes rolls both back and is passed on unchanged', async () => {
    const failure = new Error('use case failed after writing');
    await expect(
      uow.run(async () => {
        await entries.insert('a');
        await entries.insert('b');
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(await committed()).toEqual([]);
  });

  it('inside a unit of work the repository is on the transaction; the regular client is not (and does not see its rows)', async () => {
    const regular = moduleRef.get(PrismaService).client;
    await uow.run(async () => {
      const first = await entries.backend();
      await entries.insert('a');
      expect(await entries.backend()).toEqual(first);
      const outside = await regular.$queryRaw<{ ids: string[] | null }[]>`SELECT array_agg(id) AS ids FROM riftroom_test_uow.entries`;
      expect(outside[0]!.ids).toBeNull();
    });
  });

  it('concurrent units of work are isolated: no dirty reads (READ COMMITTED), and one rolling back does not affect the other', async () => {
    const aWrote = deferred();
    const bDone = deferred();
    const a = uow.run(async () => {
      await entries.insert('a');
      aWrote.resolve();
      await bDone.promise;
      // READ COMMITTED (PostgreSQL's default, kept by the unit of work): once B has committed, A's next
      // statement sees B's row next to its own uncommitted one.
      expect(await entries.ids()).toEqual(['a', 'b']);
      throw new Error('A rolls back');
    });
    a.catch(() => undefined);
    const b = uow.run(async () => {
      await aWrote.promise;
      expect(await entries.ids()).toEqual([]); // A's uncommitted row is invisible
      await entries.insert('b');
      return entries.backend();
    });
    const bBackend = await b;
    bDone.resolve();
    await expect(a).rejects.toThrow('A rolls back');

    const rows = await committed();
    expect(rows.map(({ id }) => id)).toEqual(['b']);
    expect(rows[0]!.txid).toBe(bBackend.txid);
  });

  it('two concurrent units of work use two different connections and transactions', async () => {
    const both = deferred();
    let started = 0;
    const work = async () => {
      const backend = await entries.backend();
      started += 1;
      if (started === 2) both.resolve();
      await both.promise;
      return backend;
    };
    const [x, y] = await Promise.all([uow.run(work), uow.run(work)]);
    expect(x.pid).not.toBe(y.pid);
    expect(x.txid).not.toBe(y.txid);
  });

  it('nesting joins: a nested run writes in the same transaction and commits with the outer one', async () => {
    await uow.run(async () => {
      await entries.insert('a');
      await uow.run(async () => entries.insert('b'));
    });
    const rows = await committed();
    expect(rows.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(rows[1]!.txid).toBe(rows[0]!.txid);
  });

  it('nesting: a nested failure, even when caught, rolls back everything — outer writes before and after it too', async () => {
    const nested = new Error('nested write rejected');
    const error = await uow
      .run(async () => {
        await entries.insert('a');
        await uow
          .run(async () => {
            await entries.insert('b');
            throw nested;
          })
          .catch(() => undefined);
        await entries.insert('c');
      })
      .catch((rejection: unknown) => rejection);
    expect(error).toBeInstanceOf(UnitOfWorkRollbackError);
    expect((error as UnitOfWorkRollbackError).cause).toBe(nested);
    expect(await committed()).toEqual([]);
  });

  it('a write that outlives its unit of work fails and writes nothing', async () => {
    const later = deferred();
    let escaped: Promise<void> | undefined;
    await uow.run(async () => {
      await entries.insert('a');
      escaped = later.promise.then(() => entries.insert('late'));
      escaped.catch(() => undefined);
    });
    later.resolve();
    await expect(escaped).rejects.toBeInstanceOf(UnitOfWorkClosedError);
    expect((await committed()).map(({ id }) => id)).toEqual(['a']);
  });
});
