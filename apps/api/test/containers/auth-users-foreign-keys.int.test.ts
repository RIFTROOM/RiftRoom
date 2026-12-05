import { createHash, randomUUIDv7 } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../src/platform/database/prisma-client.js';
import { migrateDeploy, startPostgres, type TestPostgres } from './preset.js';
import { sqlVerdict } from './sql-verdict.js';

/*
 * The foreign keys auth.credentials.user_id and auth.sessions.user_id → users.users(id) (ARCHITECTURE §5.5,
 * migration 20261204110000_auth_credentials_sessions), at the database level: the statements name both
 * schemas, so they live here, outside every module (B6 lets a module's code name only its own schema).
 * Two clean PostgreSQL 18 databases: one migrated from zero, one upgraded from Stage 5 data.
 */
const STAGE_5_LAST_MIGRATION = '20261204000000_users_first_model';
/** A syntactically valid Argon2id PHC string (what credentials_password_hash_argon2id admits). */
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaA';
const RESTRICT = 'ON UPDATE RESTRICT ON DELETE RESTRICT';

const legacy = [
  { id: randomUUIDv7(), email: 'legacy.fk.one@example.test' },
  { id: randomUUIDv7(), email: 'legacy.fk.two@example.test' },
];

interface Database {
  readonly container: TestPostgres;
  readonly sql: PrismaClient;
}
let fresh: Database | undefined;
let upgraded: Database | undefined;

beforeAll(async () => {
  const [clean, old] = await Promise.all([startPostgres(), startPostgres({ migrate: false })]);
  fresh = { container: clean, sql: createPrismaClient({ connectionString: clean.url }) };
  await migrateDeploy(old, { upTo: STAGE_5_LAST_MIGRATION });
  upgraded = { container: old, sql: createPrismaClient({ connectionString: old.url }) };
  for (const { id, email } of legacy) {
    await upgraded.sql.$executeRaw`INSERT INTO users.users (id, email) VALUES (${id}::uuid, ${email})`;
  }
  await migrateDeploy(old);
});

afterAll(async () => {
  try {
    await Promise.all([fresh?.sql.$disconnect(), upgraded?.sql.$disconnect()]);
  } finally {
    await Promise.all([fresh?.container.stop(), upgraded?.container.stop()]);
  }
});

const sessionRow = (userId: string, id = randomUUIDv7()) =>
  `INSERT INTO auth.sessions (id, user_id, token_hash, created_at, last_seen_at, expires_at)
   VALUES ('${id}', '${userId}', '${createHash('sha256').update(id).digest('hex')}', now(), now(), now() + interval '90 days')`;
const credentialRow = (userId: string) => `INSERT INTO auth.credentials (user_id, password_hash) VALUES ('${userId}', '${HASH}')`;

async function newAccount(database: Database): Promise<string> {
  const id = randomUUIDv7();
  await database.sql.$executeRaw`INSERT INTO users.users (id, email) VALUES (${id}::uuid, ${`fk-${id}@example.test`})`;
  return id;
}

async function orphans(database: Database): Promise<{ credentials: number; sessions: number }> {
  const [row] = await database.sql.$queryRaw<{ credentials: number; sessions: number }[]>`
    SELECT (SELECT count(*)::int FROM auth.credentials c WHERE NOT EXISTS (SELECT 1 FROM users.users u WHERE u.id = c.user_id)) AS credentials,
           (SELECT count(*)::int FROM auth.sessions s WHERE NOT EXISTS (SELECT 1 FROM users.users u WHERE u.id = s.user_id)) AS sessions`;
  return row!;
}

describe.each([
  ['migrated from zero', () => fresh!],
  ['upgraded from Stage 5 data', () => upgraded!],
])('foreign keys auth → users.users — %s', (_name, database) => {
  const verdict = (statement: string) => sqlVerdict(database().sql, statement);

  it('exist exactly as designed: users.users(id), ON DELETE / ON UPDATE RESTRICT — no cascade', async () => {
    const rows = await database().sql.$queryRaw<{ name: string; definition: string }[]>`
      SELECT conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE contype = 'f' AND connamespace = 'auth'::regnamespace ORDER BY conname`;
    expect(rows).toEqual([
      { name: 'credentials_user_id_fkey', definition: `FOREIGN KEY (user_id) REFERENCES users.users(id) ${RESTRICT}` },
      // Stage 6.3 (20261204120000_auth_email_tokens; tested in auth-email-tokens.int.test.ts).
      { name: 'email_tokens_user_id_fkey', definition: `FOREIGN KEY (user_id) REFERENCES users.users(id) ${RESTRICT}` },
      { name: 'sessions_user_id_fkey', definition: `FOREIGN KEY (user_id) REFERENCES users.users(id) ${RESTRICT}` },
    ]);
  });

  it('PostgreSQL refuses a credential or a session of an account that does not exist', async () => {
    const missing = randomUUIDv7();
    expect(await verdict(credentialRow(missing))).toBe('23503 credentials_user_id_fkey');
    expect(await verdict(sessionRow(missing))).toBe('23503 sessions_user_id_fkey');
  });

  it('accepts them for an existing account', async () => {
    const userId = await newAccount(database());
    await database().sql.$executeRawUnsafe(credentialRow(userId));
    await database().sql.$executeRawUnsafe(sessionRow(userId));
    await database().sql.$executeRawUnsafe(sessionRow(userId));
    const [counts] = await database().sql.$queryRaw<{ credentials: number; sessions: number }[]>`
      SELECT (SELECT count(*)::int FROM auth.credentials WHERE user_id = ${userId}::uuid) AS credentials,
             (SELECT count(*)::int FROM auth.sessions WHERE user_id = ${userId}::uuid) AS sessions`;
    expect(counts).toEqual({ credentials: 1, sessions: 2 });
  });

  it('an account that still has a password or a session cannot be deleted or re-keyed; one without them can', async () => {
    const withPassword = await newAccount(database());
    await database().sql.$executeRawUnsafe(credentialRow(withPassword));
    const withSession = await newAccount(database());
    await database().sql.$executeRawUnsafe(sessionRow(withSession));
    const bare = await newAccount(database());

    // 23001 restrict_violation: ON DELETE / ON UPDATE RESTRICT refuses at once (NO ACTION would say 23503).
    expect(await verdict(`DELETE FROM users.users WHERE id = '${withPassword}'`)).toBe('23001 credentials_user_id_fkey');
    expect(await verdict(`DELETE FROM users.users WHERE id = '${withSession}'`)).toBe('23001 sessions_user_id_fkey');
    expect(await verdict(`UPDATE users.users SET id = '${randomUUIDv7()}' WHERE id = '${withPassword}'`)).toBe('23001 credentials_user_id_fkey');
    expect(await verdict(`DELETE FROM users.users WHERE id = '${bare}'`)).toBe('accepted');
  });

  it('leaves no credential or session without its account', async () => {
    expect(await orphans(database())).toEqual({ credentials: 0, sessions: 0 });
  });
});

describe('the upgrade from Stage 5 data', () => {
  it('kept the existing accounts, and they can get a password and sessions (the foreign keys accept them)', async () => {
    const rows = await upgraded!.sql.$queryRaw<{ id: string; email: string }[]>`
      SELECT id::text AS id, email FROM users.users WHERE email LIKE 'legacy.fk.%' ORDER BY email`;
    expect(rows).toEqual(legacy);
    const [first, second] = legacy;
    await upgraded!.sql.$executeRawUnsafe(credentialRow(first!.id));
    await upgraded!.sql.$executeRawUnsafe(sessionRow(second!.id));
    expect(await sqlVerdict(upgraded!.sql, `DELETE FROM users.users WHERE id = '${second!.id}'`)).toBe('23001 sessions_user_id_fkey');
    expect(await orphans(upgraded!)).toEqual({ credentials: 0, sessions: 0 });
  });
});
