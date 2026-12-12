// Proves that the API rules in .dependency-cruiser.cjs — the Prisma boundary (B5), the Redis boundary (B7), the mail boundary (B8), the
// application npm allowlist (L5), the module graph (B3) and where another module's index may be imported (B2) — catch real violations and let the allowed imports through. npm rules need resolvable packages, so the fixture is copied to a temporary
// directory and given a node_modules with empty stand-in packages (node_modules is never committed).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cruise } from 'dependency-cruiser';

const require = createRequire(import.meta.url);
const config = require('../../.dependency-cruiser.cjs');

const STAND_IN_PACKAGES = [
  '@prisma/client',
  '@prisma/adapter-pg',
  'pg',
  'nestjs-cls',
  '@nestjs-cls/transactional',
  'ioredis',
  'bullmq',
  'socket.io',
  '@socket.io/redis-adapter',
  'nodemailer',
  '@nestjs/common',
  '@riftroom/contracts',
  'zod',
];
const RULE = 'api-prisma-only-in-database-or-infrastructure';
const REDIS_CLIENT_RULE = 'api-redis-client-only-in-platform-or-adapters';
const REDIS_MODULE_RULE = 'api-redis-module-only-from-redis-or-infrastructure';
const L5 = 'api-application-npm-allowlist';
const MAILER_RULE = 'api-mailer-only-in-platform-mail';
const MAIL_MODULE_RULE = 'api-mail-module-only-from-mail-or-infrastructure';

// realpath: on macOS tmpdir() is a symlink (/var -> /private/var), which dependency-cruiser rejects as baseDir.
const root = realpathSync(mkdtempSync(join(tmpdir(), 'riftroom-api-arch-')));
after(() => rmSync(root, { recursive: true, force: true }));
cpSync(fileURLToPath(new URL('./fixtures/api-arch', import.meta.url)), root, { recursive: true });
for (const name of STAND_IN_PACKAGES) {
  const dir = join(root, 'node_modules', name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', main: 'index.js' }));
  writeFileSync(join(dir, 'index.js'), 'export {};\n');
}

const { output } = await cruise(['apps'], {
  ...config.options,
  baseDir: root,
  validate: true,
  ruleSet: { forbidden: config.forbidden },
});
const violations = output.summary.violations.map((v) => ({ rule: v.rule.name, from: v.from, to: v.to }));
const rulesFrom = (from) => violations.filter((v) => v.from === from).map((v) => v.rule).toSorted();
const API = 'apps/api/src';

test('the stand-in packages resolve, so the npm part of the rule is really exercised', () => {
  const unresolvable = violations.filter((v) => v.rule === 'not-to-unresolvable');
  assert.deepEqual(unresolvable, []);
});

test('@prisma/client in application code is rejected (B5, and L5 as an npm package)', () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-prisma-client.ts`), [L5, RULE].toSorted());
});

test('platform/database from the domain is rejected (B5)', () => {
  assert.ok(rulesFrom(`${API}/modules/rooms/domain/to-database.ts`).includes(RULE));
});

test('a driver adapter elsewhere in platform, or the pg driver in start-up code, is rejected (B5)', () => {
  assert.deepEqual(rulesFrom(`${API}/platform/health/to-adapter-pg.ts`), [RULE]);
  assert.deepEqual(rulesFrom(`${API}/main-to-pg.ts`), [RULE]);
});

test('the composition root importing DatabaseModule is rejected (B5)', () => {
  assert.deepEqual(rulesFrom(`${API}/app.module.ts`), [RULE]);
});

test('transaction machinery in application, domain or shared code is rejected (B5)', () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-transaction-host.ts`), [L5, RULE].toSorted());
  // The domain also gets domain-no-npm (L1); B5 must fire on its own as well.
  assert.ok(rulesFrom(`${API}/modules/rooms/domain/to-cls.ts`).includes(RULE));
  assert.deepEqual(rulesFrom(`${API}/shared/to-transaction-host.ts`), [RULE]);
});

test('a use case may depend on the ORM-neutral UnitOfWork contract; a repository on the transaction machinery (B5)', () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/uses-unit-of-work.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/infrastructure/persistence/transactional-room.repository.ts`), []);
});

test('platform/database and a module infrastructure adapter may use Prisma (B5)', () => {
  assert.deepEqual(rulesFrom(`${API}/platform/database/prisma-client.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/platform/database/database.module.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/infrastructure/rooms-persistence.module.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/infrastructure/persistence/prisma-room.repository.ts`), []);
});

test('ioredis in application, shared or start-up code is rejected (B7; in application also L5)', () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-ioredis.ts`), [L5, REDIS_CLIENT_RULE].toSorted());
  assert.deepEqual(rulesFrom(`${API}/shared/to-ioredis.ts`), [REDIS_CLIENT_RULE]);
  assert.deepEqual(rulesFrom(`${API}/main-to-ioredis.ts`), [REDIS_CLIENT_RULE]);
});

test('the composition root or the health controller importing platform/redis is rejected (B7, explicit activation)', () => {
  assert.deepEqual(rulesFrom(`${API}/app-to-redis.module.ts`), [REDIS_MODULE_RULE]);
  assert.deepEqual(rulesFrom(`${API}/platform/health/to-redis-module.ts`), [REDIS_MODULE_RULE]);
  // Stage 7.1: platform/realtime gets its Redis connections as a broker from a module's infrastructure, never activates Redis.
  assert.deepEqual(rulesFrom(`${API}/platform/realtime/to-redis-module.ts`), [REDIS_MODULE_RULE]);
});

test('Socket.IO and its Redis adapter outside platform and module adapters are rejected (B7, Stage 7.1)', () => {
  assert.deepEqual(rulesFrom(`${API}/shared/to-socket-io.ts`), [REDIS_CLIENT_RULE]);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-redis-adapter.ts`), [L5, REDIS_CLIENT_RULE].toSorted());
  assert.deepEqual(rulesFrom(`${API}/platform/realtime/uses-socket-io.ts`), []);
});

test('platform/redis, a module infrastructure adapter and an inbound job adapter may use Redis / BullMQ (B7)', () => {
  assert.deepEqual(rulesFrom(`${API}/platform/redis/redis-client.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/platform/redis/redis.module.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/infrastructure/rooms-cache.module.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/inbound/track-end.processor.ts`), []);
});

test('application code takes only @nestjs/common and @riftroom/contracts from npm (L5)', () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/allowed-nest-and-contracts.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-node-builtin.ts`), [L5]);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-zod.ts`), [L5]);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/uses-unit-of-work.ts`), []);
});

test('modules depend on each other only along the graph of ARCHITECTURE §5.3 (B3)', () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/infrastructure/modules/allowed-to-users.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/users/infrastructure/to-rooms.ts`), ['api-module-allowlist-users']);
  assert.deepEqual(rulesFrom(`${API}/modules/music/infrastructure/to-social.ts`), ['api-module-allowlist-music']);
  assert.deepEqual(rulesFrom(`${API}/modules/reports/infrastructure/to-users.ts`), ['api-unknown-module']);
});

const B2 = 'api-module-index-only-from-adapters';
const B2_APPLICATION = 'api-module-index-in-application-types-only';

test("another module's index.ts is imported only from infrastructure and <module>.module.ts (B2)", () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/rooms.module.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/infrastructure/modules/allowed-to-users.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/domain/to-users-index.ts`), [B2]);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/inbound/to-users-index.ts`), [B2]);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/tests/to-users-index.ts`), [B2]);
});

test('application code may take only types (events) from another module (B2)', () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/allowed-users-event-type.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-users-index.ts`), [B2_APPLICATION]);
});

test('nodemailer outside platform/mail is rejected — also in a module adapter (B8; in application also L5)', () => {
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/infrastructure/to-nodemailer.ts`), [MAILER_RULE]);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-nodemailer.ts`), [L5, MAILER_RULE].toSorted());
  assert.deepEqual(rulesFrom(`${API}/platform/redis/to-nodemailer.ts`), [MAILER_RULE]);
});

test('platform/mail from the composition root, inbound or application code is rejected (B8, explicit activation)', () => {
  assert.deepEqual(rulesFrom(`${API}/app-to-mail.module.ts`), [MAIL_MODULE_RULE]);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/inbound/to-mail-module.ts`), [MAIL_MODULE_RULE]);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/application/to-mail-transport.ts`), [MAIL_MODULE_RULE]);
});

test('platform/mail uses nodemailer; a module infrastructure adapter activates mail (B8)', () => {
  assert.deepEqual(rulesFrom(`${API}/platform/mail/mail-transport.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/platform/mail/mail.module.ts`), []);
  assert.deepEqual(rulesFrom(`${API}/modules/rooms/infrastructure/rooms-mail.module.ts`), []);
});
