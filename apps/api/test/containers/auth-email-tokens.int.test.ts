import { createHash, randomUUIDv7 } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../src/platform/database/prisma-client.js';
import { migrateDeploy, migrationNames, startPostgres, type TestPostgres } from './preset.js';
import { sqlVerdict } from './sql-verdict.js';

/*
 * auth.email_tokens (Stage 6.3, migration 20261204120000_auth_email_tokens) at the database level: its constraints and
 * its foreign key to users.users, on a database migrated from zero and on one upgraded from Stage 6.2 data (accounts
 * with credentials and sessions). Lives outside the modules: the statements name both schemas (B6).
 */
const STAGE_6_2_LAST_MIGRATION = '20261204110000_auth_credentials_sessions';
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaA';
const sha = (seed: string) => createHash('sha256').update(seed).digest('hex');
const legacy = { id: randomUUIDv7(), email: 'legacy.6-2@example.test', session: randomUUIDv7() };

interface Database {
  readonly container: TestPostgres;
  readonly sql: PrismaClient;
}
let fresh: Database | undefined;
let upgraded: Database | undefined;

beforeAll(async () => {
  const [clean, old] = await Promise.all([startPostgres(), startPostgres({ migrate: false })]);
  fresh = { container: clean, sql: createPrismaClient({ connectionString: clean.url }) };
  await migrateDeploy(old, { upTo: STAGE_6_2_LAST_MIGRATION });
  upgraded = { container: old, sql: createPrismaClient({ connectionString: old.url }) };
  await upgraded.sql.$executeRaw`INSERT INTO users.users (id, email) VALUES (${legacy.id}::uuid, ${legacy.email})`;
  await upgraded.sql.$executeRaw`INSERT INTO auth.credentials (user_id, password_hash) VALUES (${legacy.id}::uuid, ${HASH})`;
  await upgraded.sql.$executeRaw`
    INSERT INTO auth.sessions (id, user_id, token_hash, created_at, last_seen_at, expires_at)
    VALUES (${legacy.session}::uuid, ${legacy.id}::uuid, ${sha(legacy.session)}, now(), now(), now() + interval '90 days')`;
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
  await database.sql.$executeRaw`INSERT INTO users.users (id, email) VALUES (${id}::uuid, ${`tok-${id}@example.test`})`;
  return id;
}

const tokenRow = (userId: string, overrides: Partial<Record<'hash' | 'created' | 'expires' | 'used' | 'superseded', string>> = {}) => {
  const values = {
    hash: `'${sha(randomUUIDv7())}'`,
    created: `now()`,
    expires: `now() + interval '24 hours'`,
    used: 'NULL',
    superseded: 'NULL',
    ...overrides,
  };
  return `INSERT INTO auth.email_tokens (id, user_id, purpose, token_hash, created_at, expires_at, used_at, superseded_at)
          VALUES ('${randomUUIDv7()}', '${userId}', 'verify_email', ${values.hash}, ${values.created}, ${values.expires}, ${values.used}, ${values.superseded})`;
};

describe.each([
  ['migrated from zero', () => fresh!],
  ['upgraded from Stage 6.2 data', () => upgraded!],
])('auth.email_tokens — %s', (_name, database) => {
  const verdict = (statement: string) => sqlVerdict(database().sql, statement);

  it('every migration is applied, in order (Stage 8.2 included)', async () => {
    const rows = await database().sql.$queryRaw<{ name: string }[]>`
      SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`;
    expect(rows.map(({ name }) => name)).toEqual(await migrationNames());
    expect(rows).toHaveLength(9);
  });

  it('accepts a valid token of an existing account', async () => {
    expect(await verdict(tokenRow(await newAccount(database())))).toBe('accepted');
  });

  it('refuses a token of a missing account, and an account with tokens cannot be deleted (RESTRICT, no cascade)', async () => {
    expect(await verdict(tokenRow(randomUUIDv7()))).toBe('23503 email_tokens_user_id_fkey');
    const userId = await newAccount(database());
    await database().sql.$executeRawUnsafe(tokenRow(userId));
    expect(await verdict(`DELETE FROM users.users WHERE id = '${userId}'`)).toBe('23001 email_tokens_user_id_fkey');
  });

  it('stores only a SHA-256 hash — never a token — and each hash once', async () => {
    const userId = await newAccount(database());
    expect(await verdict(tokenRow(userId, { hash: `'${'A'.repeat(43)}'` }))).toBe('23514 email_tokens_token_hash_sha256');
    expect(await verdict(tokenRow(userId, { hash: `'${sha('x').toUpperCase()}'` }))).toBe('23514 email_tokens_token_hash_sha256');
    const hash = `'${sha(randomUUIDv7())}'`;
    await database().sql.$executeRawUnsafe(tokenRow(userId, { hash }));
    expect(await verdict(tokenRow(userId, { hash }))).toBe('23505 email_tokens_token_hash_key');
  });

  it('times must make sense, and a token is either used or superseded, never both', async () => {
    const userId = await newAccount(database());
    expect(await verdict(tokenRow(userId, { expires: 'now()' }))).toBe('23514 email_tokens_times_valid');
    expect(await verdict(tokenRow(userId, { used: `now() - interval '1 hour'` }))).toBe('23514 email_tokens_times_valid');
    expect(await verdict(tokenRow(userId, { used: 'now()', superseded: 'now()' }))).toBe('23514 email_tokens_single_end');
    expect(await verdict(`INSERT INTO auth.email_tokens (id, user_id, purpose, token_hash, created_at, expires_at)
      VALUES ('${randomUUIDv7()}', '${userId}', 'sign_in', '${sha('p')}', now(), now() + interval '1 day')`)).toBe('22P02'); // invalid enum value: no constraint name
  });
});

describe('the upgrade from Stage 6.2 data', () => {
  it('kept the account, its password and its session; the account can get a verification token', async () => {
    const [row] = await upgraded!.sql.$queryRaw<{ email: string; verified: boolean; credentials: number; sessions: number }[]>`
      SELECT u.email, u.email_verified_at IS NOT NULL AS verified,
             (SELECT count(*)::int FROM auth.credentials WHERE user_id = u.id) AS credentials,
             (SELECT count(*)::int FROM auth.sessions WHERE user_id = u.id) AS sessions
      FROM users.users u WHERE u.id = ${legacy.id}::uuid`;
    expect(row).toEqual({ email: legacy.email, verified: false, credentials: 1, sessions: 1 });
    expect(await sqlVerdict(upgraded!.sql, tokenRow(legacy.id))).toBe('accepted');
  });
});
