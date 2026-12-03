import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: {
    decorator: { legacy: true, emitDecoratorMetadata: true },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Need real PostgreSQL / Redis: `npm run test:db` (vitest.db.config.ts) and the CI-only outage tests
    // (vitest.outage.config.ts), both run by the "Database (Prisma) and Redis" workflow.
    exclude: ['test/db/**', 'test/outage/**'],
  },
});
