import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: {
    decorator: { legacy: true, emitDecoratorMetadata: true },
  },
  test: {
    environment: 'node',
    // test/ — the platform and the app; src/modules/<module>/** — each module's own tests, next to its code.
    include: ['test/**/*.test.ts', 'src/modules/**/*.test.ts'],
    // Need real PostgreSQL / Redis: `npm run test:db` (vitest.db.config.ts) and the CI-only outage tests
    // (vitest.outage.config.ts), both run by the "Database (Prisma) and Redis" workflow; and *.int.test.ts —
    // throw-away containers of `npm run test:containers` (vitest.containers.config.ts, needs Docker).
    exclude: ['test/db/**', 'test/outage/**', '**/*.int.test.ts'],
  },
});
