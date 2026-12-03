import { defineConfig } from 'vitest/config';

/*
 * Database tests against a real, migrated PostgreSQL (DATABASE_URL). Run by the "Database (Prisma)"
 * workflow on a throw-away PostgreSQL; locally only with a database of your own. A missing or invalid
 * DATABASE_URL fails the run — these tests are never skipped.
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
