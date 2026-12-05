import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';

/*
 * Testcontainers preset for integration tests (Stage 5.5): throw-away PostgreSQL 18, Redis and — since Stage
 * 6.3 — Mailpit containers per test file, started from the same pinned images as infrastructure/docker/compose.dev.yml (a unit test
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
/** The local mail catcher of compose.dev.yml (Stage 6.3): synthetic mail only, nothing leaves the machine. */
export const MAILPIT_IMAGE = 'axllent/mailpit:v1.34.1@sha256:1c0beb8db617aa61841cfcbb166529a6c246f606059038e3b0bf08d609fbfb3d';
/** As in compose.dev.yml (ARCHITECTURE): AOF with fsync every second, and noeviction. */
export const REDIS_COMMAND = ['redis-server', '--appendonly', 'yes', '--appendfsync', 'everysec', '--maxmemory-policy', 'noeviction'];

/** Put on every container of the preset; CI checks that none is left after the run. */
export const CONTAINER_LABELS = { 'org.riftroom.test': 'containers' } as const;

const POSTGRES_USER = 'riftroom';
const POSTGRES_DB = 'riftroom';
const POSTGRES_PORT = 5432;
const REDIS_PORT = 6379;
const MAILPIT_SMTP_PORT = 1025;
const MAILPIT_HTTP_PORT = 8025;
/** First start on a fresh runner pulls the image; later starts take a few seconds. */
const STARTUP_TIMEOUT_MS = 180_000;
const MIGRATE_TIMEOUT_MS = 120_000;

const API_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCHEMA_DIR = join(API_ROOT, 'prisma', 'schema');
const MIGRATIONS_DIR = join(API_ROOT, 'prisma', 'migrations');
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

/** The migration directories of prisma/migrations, oldest first (their names start with a timestamp). */
export async function migrationNames(): Promise<string[]> {
  const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted();
}

/**
 * `prisma migrate deploy` against this container only: DATABASE_URL is replaced, never inherited.
 *
 * With `upTo`, only the migrations up to and including that one are applied — the database is left as an
 * earlier release left it, to test the upgrade from it (e.g. Stage 5 data before the Stage 6 migrations). The
 * subset is copied into a temporary directory with its own Prisma config (no URL in it: the CLI reads
 * DATABASE_URL from its environment), removed afterwards. A later deploy without `upTo` applies the rest with
 * the real config: the copies are byte-identical, so Prisma sees the same, already applied migrations.
 */
export async function migrateDeploy(database: TestPostgres, { upTo }: { upTo?: string } = {}): Promise<string> {
  if (upTo === undefined) return runMigrateDeploy(database, []);
  const names = await migrationNames();
  const last = names.indexOf(upTo);
  if (last === -1) throw new Error(`Unknown migration: ${upTo}`);
  const dir = await mkdtemp(join(tmpdir(), 'riftroom-migrations-'));
  try {
    const migrations = join(dir, 'migrations');
    for (const name of names.slice(0, last + 1)) await cp(join(MIGRATIONS_DIR, name), join(migrations, name), { recursive: true });
    await cp(join(MIGRATIONS_DIR, 'migration_lock.toml'), join(migrations, 'migration_lock.toml'));
    const config = join(dir, 'prisma.config.mjs');
    const source = [
      'export default {',
      `  schema: ${JSON.stringify(SCHEMA_DIR)},`,
      `  migrations: { path: ${JSON.stringify(migrations)} },`,
      '  datasource: { url: process.env.DATABASE_URL },',
      '};',
      '',
    ];
    await writeFile(config, source.join('\n'));
    return await runMigrateDeploy(database, ['--config', config]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function runMigrateDeploy(database: TestPostgres, extraArgs: readonly string[]): Promise<string> {
  const password = new URL(database.url).password;
  const outcome = await run(process.execPath, [PRISMA_CLI, 'migrate', 'deploy', ...extraArgs], {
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

export interface TestMailpit {
  /** `smtp://<host>:<port>` — what RIFTROOM_SMTP_URL takes. No credentials. */
  readonly smtpUrl: string;
  /** Base URL of Mailpit's HTTP API (`/api/v1/…`). */
  readonly apiUrl: string;
  stop(): Promise<void>;
}

/**
 * A fresh Mailpit (SMTP + HTTP API), empty, its data on tmpfs. The SMTP URL must point at a loopback host (the API
 * accepts no other mail server, platform/config/mail-config.ts); on a local Docker the mapped host is `localhost`.
 */
export async function startMailpit(): Promise<TestMailpit> {
  const container = await new GenericContainer(MAILPIT_IMAGE)
    .withLabels(CONTAINER_LABELS)
    .withExposedPorts(MAILPIT_SMTP_PORT, MAILPIT_HTTP_PORT)
    .withTmpFs({ '/tmp': 'rw' })
    .withHealthCheck({ test: ['CMD', '/mailpit', 'readyz'], interval: 1_000, timeout: 3_000, retries: 60 })
    .withWaitStrategy(Wait.forHealthCheck())
    .withStartupTimeout(STARTUP_TIMEOUT_MS)
    .start();
  const host = container.getHost();
  const stop = stopper(container);
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    await stop();
    throw new Error('Mailpit is not reachable on a loopback address; the API accepts only a local mail server');
  }
  return {
    smtpUrl: `smtp://${host}:${container.getMappedPort(MAILPIT_SMTP_PORT)}`,
    apiUrl: `http://${host}:${container.getMappedPort(MAILPIT_HTTP_PORT)}`,
    stop,
  };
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
