import { defineConfig } from 'vitest/config';

/*
 * Outage tests: stop and freeze PostgreSQL and Redis of a throw-away compose project and watch readiness
 * fall and recover. Run only by the "Database (Prisma) and Redis" workflow on GitHub-hosted runners —
 * they refuse to run unless RIFTROOM_OUTAGE_TESTS=1 and COMPOSE_PROJECT_NAME names a CI project, so they
 * can never stop a developer's own containers.
 */
export default defineConfig({
  oxc: {
    decorator: { legacy: true, emitDecoratorMetadata: true },
  },
  test: {
    environment: 'node',
    include: ['test/outage/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
