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
const FK = (where, places) => `${where} names the cross-module relation field ${places} — foreign key only, use the plain id`;

test('reads model owners from the schema files, enums included', () => {
  const schema = readSchema(schemaDir);
  assert.deepEqual(schema.problems, []);
  assert.deepEqual(schema.schemas, ['users', 'chat', 'rooms']);
  assert.deepEqual(Object.fromEntries(schema.owners), { Message: 'chat', MessageKind: 'chat', User: 'users', UserProfile: 'users' });
  assert.deepEqual([...schema.models].toSorted(), ['Message', 'User', 'UserProfile']);
  assert.deepEqual(Object.fromEntries(schema.crossModuleFields), { fk_author: ['Message.fk_author'], fk_chat_messages: ['User.fk_chat_messages'] });
});

test('allowed: a module using its own models, and code that only looks like model use', () => {
  assert.equal(reported['modules/users/infrastructure/allowed-own-models.ts'], undefined);
  assert.equal(reported[`${CHAT}/allowed-not-model-uses.ts`], undefined);
  assert.equal(reported[`${CHAT}/allowed-plain-foreign-key.ts`], undefined, 'the plain foreign-key column is fine');
  assert.equal(reported['modules/auth/infrastructure/to-real-fk-user.ts'], undefined, 'no such field in the fixture schema');
  assert.equal(reported['modules/users/infrastructure/to-real-fk-auth.ts'], undefined, 'no such field in the fixture schema');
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

test('violation: a cross-module (foreign-key) relation field named by either module — include, select, nested write, filter, _count, access', () => {
  const chat = FK('module chat', 'Message.fk_author');
  const users = FK('module users', 'User.fk_chat_messages');
  assert.deepEqual(reported[`${CHAT}/to-fk-include.ts`], [`4: ${chat}`, `5: ${chat}`]);
  assert.deepEqual(reported[`${CHAT}/to-fk-nested-write.ts`], [`5: ${chat}`, `6: ${chat}`]);
  assert.deepEqual(reported['modules/users/infrastructure/to-fk-back-relation.ts'], [`4: ${users}`, `5: ${users}`, `6: ${users}`, `7: ${users}`]);
});

test('nothing else is reported', () => {
  assert.deepEqual(Object.keys(reported).toSorted(), [
    `${CHAT}/to-fk-include.ts`,
    `${CHAT}/to-fk-nested-write.ts`,
    `${CHAT}/to-user-delegate.ts`,
    `${CHAT}/to-user-import.ts`,
    `${CHAT}/to-user-model-file.ts`,
    `${CHAT}/to-user-profile-element.ts`,
    `${CHAT}/to-user-profile-type.ts`,
    `${CHAT}/to-users-sql.ts`,
    'modules/presence/infrastructure/to-message.ts',
    'modules/users/infrastructure/to-fk-back-relation.ts',
    'platform/health/to-user.ts',
  ]);
});

test('schema files: models only in their module file, with the matching @@schema, each declared once', () => {
  const broken = join(FIXTURES, 'schema-broken');
  const problems = readSchema(broken).problems.map(({ file, line, message }) => `${relative(broken, file)}:${line} ${message}`);
  assert.deepEqual(problems, [
    "base.prisma:10 model Stray belongs in its module's schema file, not in base.prisma",
    'chat.prisma:10 model Reaction must have @@schema("chat") — found @@schema("users")',
    'extras.prisma:1 extras.prisma is not named after a schema of the datasource (users, chat)',
    'users.prisma:1 model User must have @@schema("users") — found no @@schema',
    'users.prisma:7 model Message is also declared in chat.prisma',
    'chat.prisma:4 relation field Message.author crosses into module users — name it fk_* (foreign key only)',
    'chat.prisma:4 relation field Message.author must not cascade — write onDelete: Restrict or NoAction (found none)',
    'chat.prisma:5 relation field Message.fk_users is a back-relation on Message, which is not a reference entity',
    'chat.prisma:12 relation field Reaction.fk_message uses the fk_ prefix, reserved for relations between modules',
    'users.prisma:3 relation field User.fk_message refers to Message, which is not a reference entity (User, Track)',
    'users.prisma:4 relation field User.fk_cascade refers to Message, which is not a reference entity (User, Track)',
    'users.prisma:4 relation field User.fk_cascade must not cascade — write onDelete: Restrict or NoAction (found Cascade)',
  ]);
});

test('the real schema: users owns User, and apps/api/src has no violation', () => {
  const real = checkPrismaBoundaries();
  assert.equal(real.owners.get('User'), 'users');
  assert.deepEqual(Object.fromEntries(real.crossModuleFields), {
    fk_user: ['Credential.fk_user', 'Session.fk_user', 'EmailToken.fk_user', 'TrackLike.fk_user', 'RecentPlay.fk_user'],
    fk_playlist_tracks: ['Track.fk_playlist_tracks'],
    fk_owner: ['Playlist.fk_owner'],
    fk_track: ['PlaylistTrack.fk_track'],
    fk_auth_credential: ['User.fk_auth_credential'],
    fk_auth_sessions: ['User.fk_auth_sessions'],
    fk_auth_email_tokens: ['User.fk_auth_email_tokens'],
    fk_music_likes: ['User.fk_music_likes'],
    fk_music_recent_plays: ['User.fk_music_recent_plays'],
    fk_playlists: ['User.fk_playlists'],
  });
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

test('the real schema: the auth foreign keys cannot be navigated from auth or from users', () => {
  const real = byFile(checkPrismaBoundaries({ schemaDir: DEFAULT_SCHEMA_DIR, sourceDir }), sourceDir);
  const auth = FK('module auth', 'Credential.fk_user, Session.fk_user, EmailToken.fk_user, TrackLike.fk_user, RecentPlay.fk_user');
  assert.deepEqual(real['modules/auth/infrastructure/to-real-fk-user.ts'], [`5: ${auth}`, `6: ${auth}`, `7: ${auth}`]);
  assert.deepEqual(real['modules/users/infrastructure/to-real-fk-auth.ts'], [
    `5: ${FK('module users', 'User.fk_auth_sessions')}`,
    `6: ${FK('module users', 'User.fk_auth_credential')}`,
    `7: ${FK('module users', 'User.fk_auth_email_tokens')}`,
  ]);
});

test('the command exits 0 on the repository and prints a summary', () => {
  const output = execFileSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.match(output, /no violations/);
  assert.match(output, /users: User/);
  assert.match(
    output,
    /never named: Credential\.fk_user, Session\.fk_user, EmailToken\.fk_user, TrackLike\.fk_user, RecentPlay\.fk_user, Track\.fk_playlist_tracks, Playlist\.fk_owner, PlaylistTrack\.fk_track, User\.fk_auth_credential, User\.fk_auth_sessions, User\.fk_auth_email_tokens, User\.fk_music_likes, User\.fk_music_recent_plays, User\.fk_playlists/,
  );
});
