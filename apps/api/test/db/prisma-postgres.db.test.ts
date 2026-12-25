import { afterAll, describe, expect, it } from 'vitest';
import { loadDatabaseConfig } from '../../src/platform/config/database-config.js';
import { createPrismaClient } from '../../src/platform/database/prisma-client.js';

/*
 * Runs against a real PostgreSQL 18 after `prisma migrate deploy` (see the "Database (Prisma)" workflow).
 * Every query goes through PrismaClient and the @prisma/adapter-pg driver adapter.
 */
const MODULE_SCHEMAS = ['auth', 'chat', 'music', 'notifications', 'playlists', 'rooms', 'social', 'users'];
const MIGRATIONS = [
  '20261203000000_platform_module_schemas',
  '20261204000000_users_first_model',
  '20261204100000_users_account_profile',
  '20261204110000_auth_credentials_sessions',
  '20261204120000_auth_email_tokens',
  '20261206100000_auth_password_reset',
  '20261212100000_music_catalog',
  '20261225100000_music_covers_lyrics_recent',
  '20261225110000_playlists',
];

// A missing or invalid DATABASE_URL throws here and fails the run: these tests are never skipped.
const prisma = createPrismaClient(loadDatabaseConfig(process.env));

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PrismaClient over @prisma/adapter-pg against PostgreSQL', () => {
  it('runs a query and binds parameters', async () => {
    const value = 'riftroom';
    expect(await prisma.$queryRaw`SELECT 1::int AS one, ${value}::text AS bound`).toEqual([{ one: 1, bound: 'riftroom' }]);
  });

  it('talks to PostgreSQL 18', async () => {
    const [row] = await prisma.$queryRaw<{ version: number }[]>`SELECT current_setting('server_version_num')::int AS version`;
    expect(row!.version).toBeGreaterThanOrEqual(180_000);
    expect(row!.version).toBeLessThan(190_000);
  });

  it('every migration is applied exactly once and finished, in order', async () => {
    const rows = await prisma.$queryRaw<{ name: string; finished: boolean; rolledBack: boolean; steps: number }[]>`
      SELECT migration_name AS name, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS "rolledBack",
             applied_steps_count AS steps
      FROM _prisma_migrations ORDER BY started_at`;
    expect(rows).toEqual(MIGRATIONS.map((name) => ({ name, finished: true, rolledBack: false, steps: 1 })));
  });

  it('created one schema per backend module; tables so far: users (Stage 5.6, 6.1) and auth (Stage 6.2, 6.3), music (Stage 8.2)', async () => {
    const schemas = await prisma.$queryRaw<{ name: string }[]>`
      SELECT schema_name AS name FROM information_schema.schemata WHERE schema_name = ANY(${MODULE_SCHEMAS}) ORDER BY schema_name`;
    expect(schemas.map(({ name }) => name)).toEqual(MODULE_SCHEMAS);

    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT table_schema || '.' || table_name AS name FROM information_schema.tables
      WHERE table_schema = ANY(${MODULE_SCHEMAS}) ORDER BY 1`;
    expect(tables.map(({ name }) => name)).toEqual(['auth.credentials', 'auth.email_tokens', 'auth.sessions', 'music.likes', 'music.local_audio_tracks', 'music.recent_plays', 'music.track_sources', 'music.tracks', 'playlists.playlist_tracks', 'playlists.playlists', 'users.privacy', 'users.profiles', 'users.users']);
  });
});
