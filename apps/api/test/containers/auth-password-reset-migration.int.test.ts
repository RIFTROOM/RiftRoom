import { createHash, randomUUIDv7 } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../src/platform/database/prisma-client.js';
import { migrateDeploy, migrationNames, startPostgres, type TestPostgres } from './preset.js';
import { sqlVerdict } from './sql-verdict.js';

/*
 * Migration 20261206100000_auth_password_reset (Stage 6.5) at the database level: the `reset_password` purpose and
 * auth.credentials.password_version, on a database migrated from zero and on one upgraded from Stage 6.4 data (an
 * account with a password, a session and a verification link). Lives outside the modules: the statements name both
 * schemas (B6). Both containers are removed afterwards.
 */
const STAGE_6_4_LAST_MIGRATION = '20261204120000_auth_email_tokens';
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaA';
const sha = (seed: string) => createHash('sha256').update(seed).digest('hex');
const legacy = { id: randomUUIDv7(), email: 'legacy.6-4@example.test', session: randomUUIDv7(), token: sha(randomUUIDv7()) };

interface Database {
  readonly container: TestPostgres;
  readonly sql: PrismaClient;
}
let fresh: Database | undefined;
let upgraded: Database | undefined;

beforeAll(async () => {
  const [clean, old] = await Promise.all([startPostgres(), startPostgres({ migrate: false })]);
  fresh = { container: clean, sql: createPrismaClient({ connectionString: clean.url }) };
  await migrateDeploy(old, { upTo: STAGE_6_4_LAST_MIGRATION });
  upgraded = { container: old, sql: createPrismaClient({ connectionString: old.url }) };
  const sql = upgraded.sql;
  await sql.$executeRaw`INSERT INTO users.users (id, email) VALUES (${legacy.id}::uuid, ${legacy.email})`;
  await sql.$executeRaw`INSERT INTO auth.credentials (user_id, password_hash) VALUES (${legacy.id}::uuid, ${HASH})`;
  await sql.$executeRaw`
    INSERT INTO auth.sessions (id, user_id, token_hash, created_at, last_seen_at, expires_at)
    VALUES (${legacy.session}::uuid, ${legacy.id}::uuid, ${sha(legacy.session)}, now(), now(), now() + interval '90 days')`;
  await sql.$executeRaw`
    INSERT INTO auth.email_tokens (id, user_id, purpose, token_hash, created_at, expires_at)
    VALUES (${randomUUIDv7()}::uuid, ${legacy.id}::uuid, 'verify_email', ${legacy.token}, now(), now() + interval '24 hours')`;
  await migrateDeploy(old);
});

afterAll(async () => {
  try {
    await Promise.all([fresh?.sql.$disconnect(), upgraded?.sql.$disconnect()]);
  } finally {
    await Promise.all([fresh?.container.stop(), upgraded?.container.stop()]);
  }
});

async function newAccount(database: Database): Promise<string> {
  const id = randomUUIDv7();
  await database.sql.$executeRaw`INSERT INTO users.users (id, email) VALUES (${id}::uuid, ${`reset-${id}@example.test`})`;
  return id;
}

const tokenOf = (userId: string, purpose: string) => `
  INSERT INTO auth.email_tokens (id, user_id, purpose, token_hash, created_at, expires_at)
  VALUES ('${randomUUIDv7()}', '${userId}', '${purpose}', '${sha(randomUUIDv7())}', now(), now() + interval '30 minutes')`;

describe.each([
  ['migrated from zero', () => fresh!],
  ['upgraded from Stage 6.4 data', () => upgraded!],
])('password reset schema — %s', (_name, database) => {
  const verdict = (statement: string) => sqlVerdict(database().sql, statement);

  it('every migration is applied, the password reset migration after the other auth ones', async () => {
    const rows = await database().sql.$queryRaw<{ name: string }[]>`
      SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`;
    expect(rows.map(({ name }) => name)).toEqual(await migrationNames());
    expect(rows.filter(({ name }) => name.includes('_auth_')).at(-1)!.name).toBe('20261206100000_auth_password_reset');
  });

  it('the purpose enum has exactly verify_email and reset_password; nothing else is accepted', async () => {
    const values = await database().sql.$queryRaw<{ value: string }[]>`
      SELECT e.enumlabel AS value FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'auth' AND t.typname = 'email_token_purpose' ORDER BY e.enumsortorder`;
    expect(values.map(({ value }) => value)).toEqual(['verify_email', 'reset_password']);
    const userId = await newAccount(database());
    expect(await verdict(tokenOf(userId, 'reset_password'))).toBe('accepted');
    expect(await verdict(tokenOf(userId, 'sign_in'))).toBe('22P02');
  });

  it('password_version: NOT NULL, starts at 1, never below 1', async () => {
    const userId = await newAccount(database());
    await database().sql.$executeRaw`INSERT INTO auth.credentials (user_id, password_hash) VALUES (${userId}::uuid, ${HASH})`;
    const [row] = await database().sql.$queryRaw<{ version: number }[]>`
      SELECT password_version AS version FROM auth.credentials WHERE user_id = ${userId}::uuid`;
    expect(row!.version).toBe(1);
    expect(await verdict(`UPDATE auth.credentials SET password_version = 0 WHERE user_id = '${userId}'`)).toBe(
      '23514 credentials_password_version_positive',
    );
    // NOT NULL (PostgreSQL 18 may name the constraint or not: only the SQLSTATE is checked).
    expect(await verdict(`UPDATE auth.credentials SET password_version = NULL WHERE user_id = '${userId}'`)).toMatch(/^23502\b/);
  });
});

describe('the upgrade from Stage 6.4 data', () => {
  it('kept the account, its password (at version 1), its session and its verification link', async () => {
    const [row] = await upgraded!.sql.$queryRaw<{ hash: string; version: number; sessions: number; tokens: number }[]>`
      SELECT c.password_hash AS hash, c.password_version AS version,
             (SELECT count(*)::int FROM auth.sessions s WHERE s.user_id = c.user_id AND s.revoked_at IS NULL) AS sessions,
             (SELECT count(*)::int FROM auth.email_tokens t WHERE t.user_id = c.user_id AND t.token_hash = ${legacy.token}
                AND t.purpose = 'verify_email' AND t.used_at IS NULL) AS tokens
      FROM auth.credentials c WHERE c.user_id = ${legacy.id}::uuid`;
    expect(row).toEqual({ hash: HASH, version: 1, sessions: 1, tokens: 1 });
    expect(await sqlVerdict(upgraded!.sql, tokenOf(legacy.id, 'reset_password'))).toBe('accepted');
  });
});
