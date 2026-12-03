import { defineConfig } from 'vitest/config';

/*
 * Tests against a real, migrated PostgreSQL (DATABASE_URL) and a real Redis (REDIS_URL). Run by the
 * "Database (Prisma) and Redis" workflow on throw-away services; locally only with services of your own.
 * A missing or invalid DATABASE_URL / REDIS_URL fails the run — these tests are never skipped.
 */
export default defineConfig({
  // Same decorator handling as vitest.config.ts: the Nest tests need it.
  oxc: {
    decorator: { legacy: true, emitDecoratorMetadata: true },
  },
  test: {
    environment: 'node',
    include: ['test/db/**/*.test.ts'],
    fileParallelism: false,
  },
});
