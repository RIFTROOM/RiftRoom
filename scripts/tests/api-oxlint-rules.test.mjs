// Proves the name part of L5 (PROJECT_STRUCTURE §3.2): in apps/api, application code may take only Injectable and
// Inject from @nestjs/common — enforced by oxlint no-restricted-imports in apps/api/.oxlintrc.json (dependency-cruiser
// sees packages, not names). Runs the real oxlint with the real API configuration on a temporary copy of
// fixtures/api-oxlint laid out like apps/api.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const OXLINT = join(REPO, 'apps/api/node_modules/.bin/oxlint');

const root = realpathSync(mkdtempSync(join(tmpdir(), 'riftroom-api-oxlint-')));
after(() => rmSync(root, { recursive: true, force: true }));
// The API config extends ../../packages/config/oxlint/base.json: keep that relative layout.
mkdirSync(join(root, 'apps/api'), { recursive: true });
cpSync(join(REPO, 'packages/config/oxlint'), join(root, 'packages/config/oxlint'), { recursive: true });
cpSync(join(REPO, 'apps/api/.oxlintrc.json'), join(root, 'apps/api/.oxlintrc.json'));
cpSync(fileURLToPath(new URL('./fixtures/api-oxlint/src', import.meta.url)), join(root, 'apps/api/src'), { recursive: true });

const run = spawnSync(OXLINT, ['-c', '.oxlintrc.json', '--format', 'json', 'src'], { cwd: join(root, 'apps/api'), encoding: 'utf8' });
const diagnostics = JSON.parse(run.stdout).diagnostics.map((d) => ({ rule: d.code, file: d.filename }));
const rulesIn = (file) => diagnostics.filter((d) => d.file.endsWith(file)).map((d) => d.rule);
const RESTRICTED = 'eslint(no-restricted-imports)';
const APP = 'src/modules/rooms/application';

test('Injectable and Inject are allowed in application code', () => {
  assert.deepEqual(rulesIn(`${APP}/allowed-injectable.ts`), []);
});

test('any other name, or a namespace import, of @nestjs/common in application code is rejected', () => {
  assert.deepEqual(rulesIn(`${APP}/to-module.ts`), [RESTRICTED]);
  assert.deepEqual(rulesIn(`${APP}/to-namespace.ts`), [RESTRICTED]);
});

test('outside application/ the restriction does not apply', () => {
  assert.deepEqual(rulesIn('src/modules/rooms/infrastructure/allowed-module.ts'), []);
});

test('nothing else is reported, and oxlint exits non-zero because of the violations', () => {
  assert.equal(diagnostics.length, 2);
  assert.notEqual(run.status, 0);
});
