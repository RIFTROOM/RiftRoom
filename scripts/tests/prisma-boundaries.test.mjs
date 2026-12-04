// Proves that B6 (scripts/check-prisma-boundaries.mjs) catches real violations and lets the allowed uses
// through — on the static fixtures in fixtures/prisma-boundaries, and on the real apps/api/prisma/schema.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrismaBoundaries, DEFAULT_SCHEMA_DIR, DEFAULT_SOURCE_DIR, readSchema } from '../check-prisma-boundaries.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/prisma-boundaries/', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../check-prisma-boundaries.mjs', import.meta.url));
const schemaDir = join(FIXTURES, 'schema');
const sourceDir = join(FIXTURES, 'src');

const fixture = checkPrismaBoundaries({ schemaDir, sourceDir });
const byFile = (result, dir) => {
  const found = {};
  for (const { file, line, message } of result.violations) (found[relative(dir, file)] ??= []).push(`${line}: ${message}`);
  return found;
};
const reported = byFile(fixture, sourceDir);
const CHAT = 'modules/chat/infrastructure';

test('reads model owners from the schema files, enums included', () => {
  const schema = readSchema(schemaDir);
  assert.deepEqual(schema.problems, []);
  assert.deepEqual(schema.schemas, ['users', 'chat', 'rooms']);
  assert.deepEqual(Object.fromEntries(schema.owners), { Message: 'chat', MessageKind: 'chat', User: 'users', UserProfile: 'users' });
  assert.deepEqual([...schema.models].toSorted(), ['Message', 'User', 'UserProfile']);
});

test('allowed: a module using its own models, and code that only looks like model use', () => {
  assert.equal(reported['modules/users/infrastructure/allowed-own-models.ts'], undefined);
  assert.equal(reported[`${CHAT}/allowed-not-model-uses.ts`], undefined);
  assert.equal(reported['platform/database/generated/prisma/client.ts'], undefined, 'generated client is not scanned');
});

test('violation: another module’s model delegate, by property or element access', () => {
  assert.deepEqual(reported[`${CHAT}/to-user-delegate.ts`], ['4: module chat uses the delegate of model User (schema users)']);
  assert.deepEqual(reported[`${CHAT}/to-user-profile-element.ts`], ['4: module chat uses the delegate of model UserProfile (schema users)']);
});

test('violation: another module’s client types, generated model types and model files', () => {
  assert.deepEqual(reported[`${CHAT}/to-user-profile-type.ts`], [
    '4: module chat uses the type Prisma.UserProfileWhereInput of model UserProfile (schema users)',
  ]);
  assert.deepEqual(reported[`${CHAT}/to-user-import.ts`], ['2: module chat uses the generated type User of model User (schema users)']);
  assert.deepEqual(reported[`${CHAT}/to-user-model-file.ts`], ['2: module chat uses the generated model file of model User (schema users)']);
});

test('violation: raw SQL naming another module’s schema, quoted or not', () => {
  assert.deepEqual(reported[`${CHAT}/to-users-sql.ts`], [
    '4: module chat uses raw SQL on schema "users"',
    '5: module chat uses raw SQL on schema "users"',
  ]);
});

test('violation: a module without a schema file, and code outside modules/', () => {
  assert.deepEqual(reported['modules/presence/infrastructure/to-message.ts'], [
    '4: module presence uses the delegate of model Message (schema chat)',
  ]);
  assert.deepEqual(reported['platform/health/to-user.ts'], ['4: code outside modules/ uses the delegate of model User (schema users)']);
});

test('nothing else is reported', () => {
  assert.deepEqual(Object.keys(reported).toSorted(), [
    `${CHAT}/to-user-delegate.ts`,
    `${CHAT}/to-user-import.ts`,
    `${CHAT}/to-user-model-file.ts`,
    `${CHAT}/to-user-profile-element.ts`,
    `${CHAT}/to-user-profile-type.ts`,
    `${CHAT}/to-users-sql.ts`,
    'modules/presence/infrastructure/to-message.ts',
    'platform/health/to-user.ts',
  ]);
});

test('schema files: models only in their module file, with the matching @@schema, each declared once', () => {
  const broken = join(FIXTURES, 'schema-broken');
  const problems = readSchema(broken).problems.map(({ file, line, message }) => `${relative(broken, file)}:${line} ${message}`);
  assert.deepEqual(problems, [
    "base.prisma:10 model Stray belongs in its module's schema file, not in base.prisma",
    'chat.prisma:7 model Reaction must have @@schema("chat") — found @@schema("users")',
    'extras.prisma:1 extras.prisma is not named after a schema of the datasource (users, chat)',
    'users.prisma:1 model User must have @@schema("users") — found no @@schema',
    'users.prisma:5 model Message is also declared in chat.prisma',
  ]);
});

test('the real schema: users owns User, and apps/api/src has no violation', () => {
  const real = checkPrismaBoundaries();
  assert.equal(real.owners.get('User'), 'users');
  assert.deepEqual(real.violations, []);
  assert.ok(real.files > 0);
  assert.deepEqual(readSchema(DEFAULT_SCHEMA_DIR).problems, []);
  assert.ok(DEFAULT_SOURCE_DIR.endsWith(join('apps', 'api', 'src')));
});

test('the real schema catches the fixture violations on its own models', () => {
  const real = byFile(checkPrismaBoundaries({ schemaDir: DEFAULT_SCHEMA_DIR, sourceDir }), sourceDir);
  assert.deepEqual(real[`${CHAT}/to-user-delegate.ts`], ['4: module chat uses the delegate of model User (schema users)']);
  assert.deepEqual(real[`${CHAT}/to-users-sql.ts`], [
    '4: module chat uses raw SQL on schema "users"',
    '5: module chat uses raw SQL on schema "users"',
  ]);
  assert.deepEqual(real['platform/health/to-user.ts'], ['4: code outside modules/ uses the delegate of model User (schema users)']);
  assert.equal(real['modules/users/infrastructure/allowed-own-models.ts'], undefined);
});

test('the command exits 0 on the repository and prints a summary', () => {
  const output = execFileSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.match(output, /no violations/);
  assert.match(output, /users: User/);
});
