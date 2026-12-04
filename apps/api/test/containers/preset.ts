import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';

/*
 * Testcontainers preset for integration tests (Stage 5.5): throw-away PostgreSQL 18 and Redis containers
 * per test file, started from the same pinned images as infrastructure/docker/compose.dev.yml (a unit test
 * keeps the two in step: test/containers-preset.test.ts).
 *
 * - Isolation: every container is new and empty; its data lives on tmpfs (no Docker volume is created),
 *   PostgreSQL gets a random password, and only the URL built here is used. DATABASE_URL / REDIS_URL of
 *   the environment are never read — a developer's or CI's database cannot be touched.
 * - Cleanup: `stop()` removes the container (and anything attached to it); call it in `afterAll`. A failed
 *   start-up or migration stops its container before rethrowing. If the test process itself dies,
 *   Testcontainers' reaper (Ryuk) removes every container of the session.
 * - Needs a Docker-compatible runtime: run by `npm run test:containers` — in CI on GitHub-hosted runners.
 */
export const POSTGRES_IMAGE =
  'postgres:18.7-trixie@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328';
export const REDIS_IMAGE = 'redis:8.12.0@sha256:56a1737794e36c3ebe8a4544a8ab421af3ab1a6488fb2238aec228c404933fed';
/** As in compose.dev.yml (ARCHITECTURE): AOF with fsync every second, and noeviction. */
export const REDIS_COMMAND = ['redis-server', '--appendonly', 'yes', '--appendfsync', 'everysec', '--maxmemory-policy', 'noeviction'];

/** Put on every container of the preset; CI checks that none is left after the run. */
export const CONTAINER_LABELS = { 'org.riftroom.test': 'containers' } as const;

const POSTGRES_USER = 'riftroom';
const POSTGRES_DB = 'riftroom';
const POSTGRES_PORT = 5432;
const REDIS_PORT = 6379;
/** First start on a fresh runner pulls the image; later starts take a few seconds. */
const STARTUP_TIMEOUT_MS = 180_000;
const MIGRATE_TIMEOUT_MS = 120_000;

const API_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PRISMA_CLI = join(dirname(createRequire(import.meta.url).resolve('prisma/package.json')), 'build', 'index.js');
const run = promisify(execFile);

export interface TestPostgres {
  /** Secret: holds the random password. Never log it. */
  readonly url: string;
  readonly host: string;
  readonly port: number;
  /** Removes the container; safe to call more than once. */
  stop(): Promise<void>;
}

export interface TestRedis {
  readonly url: string;
  readonly host: string;
  readonly port: number;
  stop(): Promise<void>;
}

/**
 * A fresh PostgreSQL 18; with `migrate` (the default) every migration of prisma/migrations is applied by
 * `prisma migrate deploy`, exactly as in a deployment — from zero.
 */
export async function startPostgres({ migrate = true }: { migrate?: boolean } = {}): Promise<TestPostgres> {
  const password = randomBytes(24).toString('base64url');
  const container = await new GenericContainer(POSTGRES_IMAGE)
    .withLabels(CONTAINER_LABELS)
    .withEnvironment({ POSTGRES_USER, POSTGRES_DB, POSTGRES_PASSWORD: password })
    .withExposedPorts(POSTGRES_PORT)
    // The image declares /var/lib/postgresql as a volume; tmpfs there means no Docker volume is created.
    .withTmpFs({ '/var/lib/postgresql': 'rw' })
    // Over TCP, as in compose.dev.yml: during initialisation the server listens on the Unix socket only.
    .withHealthCheck({
      test: ['CMD', 'pg_isready', '-h', '127.0.0.1', '-p', String(POSTGRES_PORT), '-U', POSTGRES_USER, '-d', POSTGRES_DB],
      interval: 1_000,
      timeout: 3_000,
      retries: 60,
      startPeriod: 1_000,
    })
    .withWaitStrategy(Wait.forHealthCheck())
    .withStartupTimeout(STARTUP_TIMEOUT_MS)
    .start();

  const database = postgresOf(container, password);
  try {
    if (migrate) await migrateDeploy(database);
    return database;
  } catch (error) {
    await database.stop();
    throw error;
  }
}

/** `prisma migrate deploy` against this container only: DATABASE_URL is replaced, never inherited. */
export async function migrateDeploy(database: TestPostgres): Promise<string> {
  const password = new URL(database.url).password;
  const outcome = await run(process.execPath, [PRISMA_CLI, 'migrate', 'deploy'], {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: database.url, CHECKPOINT_DISABLE: '1' },
    timeout: MIGRATE_TIMEOUT_MS,
  }).then(
    ({ stdout }) => ({ ok: true as const, stdout }),
    (error: unknown) => ({ ok: false as const, error: error as { stdout?: string; stderr?: string } }),
  );
  if (outcome.ok) return outcome.stdout;
  // Prisma's output names host and database, not the password — redacted all the same. The original error
  // is not attached as `cause`: it would carry the unredacted output.
  const { stdout = '', stderr = '' } = outcome.error;
  const output = `${stdout}\n${stderr}`.replaceAll(password, '<redacted>').replaceAll(database.url, '<redacted>');
  throw new Error(`prisma migrate deploy failed:\n${output}`);
}

/** A fresh Redis with the development configuration (AOF, noeviction) and no data. */
export async function startRedis(): Promise<TestRedis> {
  const container = await new GenericContainer(REDIS_IMAGE)
    .withLabels(CONTAINER_LABELS)
    .withCommand(REDIS_COMMAND)
    .withExposedPorts(REDIS_PORT)
    .withTmpFs({ '/data': 'rw' })
    .withHealthCheck({ test: ['CMD-SHELL', 'redis-cli ping | grep -qx PONG'], interval: 1_000, timeout: 3_000, retries: 60 })
    .withWaitStrategy(Wait.forHealthCheck())
    .withStartupTimeout(STARTUP_TIMEOUT_MS)
    .start();
  const host = container.getHost();
  const port = container.getMappedPort(REDIS_PORT);
  return { url: `redis://${host}:${port}`, host, port, stop: stopper(container) };
}

function postgresOf(container: StartedTestContainer, password: string): TestPostgres {
  const host = container.getHost();
  const port = container.getMappedPort(POSTGRES_PORT);
  const url = `postgresql://${POSTGRES_USER}:${password}@${host}:${port}/${POSTGRES_DB}`;
  return { url, host, port, stop: stopper(container) };
}

function stopper(container: StartedTestContainer): () => Promise<void> {
  let stopped: Promise<unknown> | undefined;
  return async () => {
    stopped ??= container.stop({ remove: true, removeVolumes: true });
    await stopped;
  };
}
