import { readdirSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../src/platform/database/prisma-client.js';
import { migrateDeploy, startPostgres, type TestPostgres } from './preset.js';

/*
 * The PostgreSQL preset itself: a clean PostgreSQL 18 per file, and every migration of prisma/migrations
 * applied from zero by `prisma migrate deploy` — the ROADMAP acceptance "migrations apply from zero".
 */
const MIGRATIONS = readdirSync(new URL('../../prisma/migrations', import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .toSorted();
const MODULE_SCHEMAS = ['auth', 'chat', 'music', 'notifications', 'playlists', 'rooms', 'social', 'users'];

let database: TestPostgres | undefined;
let prisma: PrismaClient | undefined;

beforeAll(async () => {
  database = await startPostgres();
  prisma = createPrismaClient({ connectionString: database.url });
});

afterAll(async () => {
  try {
    await prisma?.$disconnect();
  } finally {
    await database?.stop();
  }
});

describe('Testcontainers preset — PostgreSQL', () => {
  it('is PostgreSQL 18', async () => {
    const [row] = await prisma!.$queryRaw<{ version: number }[]>`SELECT current_setting('server_version_num')::int AS version`;
    expect(row!.version).toBeGreaterThanOrEqual(180_000);
    expect(row!.version).toBeLessThan(190_000);
  });

  it('applied every migration from zero, each exactly once and finished', async () => {
    expect(MIGRATIONS).toEqual([
      '20261203000000_platform_module_schemas',
      '20261204000000_users_first_model',
      '20261204100000_users_account_profile',
      '20261204110000_auth_credentials_sessions',
      '20261204120000_auth_email_tokens',
      '20261206100000_auth_password_reset',
      '20261212100000_music_catalog',
      '20261225100000_music_covers_lyrics_recent',
      '20261225110000_playlists',
    ]);
    const rows = await prisma!.$queryRaw<{ name: string; finished: boolean; rolledBack: boolean }[]>`
      SELECT migration_name AS name, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS "rolledBack"
      FROM _prisma_migrations ORDER BY migration_name`;
    expect(rows).toEqual(MIGRATIONS.map((name) => ({ name, finished: true, rolledBack: false })));
  });

  it('a second deploy applies nothing', async () => {
    expect(await migrateDeploy(database!)).toContain('No pending migrations to apply');
  });

  it('has the module schemas, with the tables of users (Stage 5.6, 6.1), auth (6.2, 6.3), music (8.2) and playlists only', async () => {
    const schemas = await prisma!.$queryRaw<{ name: string }[]>`
      SELECT schema_name AS name FROM information_schema.schemata WHERE schema_name = ANY(${MODULE_SCHEMAS}) ORDER BY schema_name`;
    expect(schemas.map(({ name }) => name)).toEqual(MODULE_SCHEMAS);

    const tables = await prisma!.$queryRaw<{ name: string }[]>`
      SELECT table_schema || '.' || table_name AS name FROM information_schema.tables
      WHERE table_schema = ANY(${MODULE_SCHEMAS}) ORDER BY 1`;
    expect(tables.map(({ name }) => name)).toEqual([
      'auth.credentials',
      'auth.email_tokens',
      'auth.sessions',
      'music.likes',
      'music.local_audio_tracks',
      'music.recent_plays',
      'music.track_sources',
      'music.tracks',
      'playlists.playlist_tracks',
      'playlists.playlists',
      'users.privacy',
      'users.profiles',
      'users.users',
    ]);
  });

  it('starts empty: no user exists', async () => {
    const [row] = await prisma!.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM users.users`;
    expect(row!.count).toBe(0);
  });
});
