import { afterAll, describe, expect, it } from 'vitest';
import { loadDatabaseConfig } from '../../src/platform/config/database-config.js';
import { createPrismaClient } from '../../src/platform/database/prisma-client.js';

/*
 * Runs against a real PostgreSQL 18 after `prisma migrate deploy` (see the "Database (Prisma)" workflow).
 * Every query goes through PrismaClient and the @prisma/adapter-pg driver adapter.
 */
const MODULE_SCHEMAS = ['auth', 'chat', 'music', 'notifications', 'playlists', 'rooms', 'social', 'users'];
const INITIAL_MIGRATION = '20261203000000_platform_module_schemas';

// A missing or invalid DATABASE_URL throws here and fails the run: these tests are never skipped.
const prisma = createPrismaClient(loadDatabaseConfig(process.env));

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PrismaClient over @prisma/adapter-pg against PostgreSQL', () => {
  it('runs a query and binds parameters', async () => {
    const value = 'riftroom';
    expect(await prisma.$queryRaw`SELECT 1::int AS one, ${value}::text AS bound`).toEqual([{ one: 1, bound: 'riftroom' }]);
  });

  it('talks to PostgreSQL 18', async () => {
    const [row] = await prisma.$queryRaw<{ version: number }[]>`SELECT current_setting('server_version_num')::int AS version`;
    expect(row!.version).toBeGreaterThanOrEqual(180_000);
    expect(row!.version).toBeLessThan(190_000);
  });

  it('the initial migration is applied exactly once and finished', async () => {
    const rows = await prisma.$queryRaw<{ name: string; finished: boolean; rolledBack: boolean; steps: number }[]>`
      SELECT migration_name AS name, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS "rolledBack",
             applied_steps_count AS steps
      FROM _prisma_migrations ORDER BY started_at`;
    expect(rows).toEqual([{ name: INITIAL_MIGRATION, finished: true, rolledBack: false, steps: 1 }]);
  });

  it('created one schema per backend module, with no tables in them', async () => {
    const schemas = await prisma.$queryRaw<{ name: string }[]>`
      SELECT schema_name AS name FROM information_schema.schemata WHERE schema_name = ANY(${MODULE_SCHEMAS}) ORDER BY schema_name`;
    expect(schemas.map(({ name }) => name)).toEqual(MODULE_SCHEMAS);

    const [tables] = await prisma.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = ANY(${MODULE_SCHEMAS})`;
    expect(tables!.count).toBe(0);
  });
});
