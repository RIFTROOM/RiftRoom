import { defineConfig } from 'vitest/config';

/*
 * Integration tests on throw-away containers (Testcontainers, test/containers/preset.ts): every
 * *.int.test.ts file starts its own clean PostgreSQL 18 / Redis from the images pinned in
 * infrastructure/docker/compose.dev.yml and removes it afterwards. Needs a Docker-compatible runtime — in
 * CI on GitHub-hosted runners ("Integration tests (Testcontainers)" in database.yml).
 *
 * The tests use only the URLs the preset builds for its containers. DATABASE_URL and REDIS_URL of the
 * environment are removed here, before any test worker starts, so not even a mistake could reach a
 * developer's or CI's own database.
 */
delete process.env.DATABASE_URL;
delete process.env.REDIS_URL;

export default defineConfig({
  oxc: {
    decorator: { legacy: true, emitDecoratorMetadata: true },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.int.test.ts', 'test/containers/**/*.int.test.ts'],
    // One container set at a time keeps the runner's memory and Docker load predictable.
    fileParallelism: false,
    // The first start on a fresh runner pulls the images.
    hookTimeout: 240_000,
    testTimeout: 60_000,
  },
});
