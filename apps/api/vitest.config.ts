import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: {
    decorator: { legacy: true, emitDecoratorMetadata: true },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Database tests need a real PostgreSQL: `npm run test:db` (vitest.db.config.ts), run in CI.
    exclude: ['test/db/**'],
  },
});
