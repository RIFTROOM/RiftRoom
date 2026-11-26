import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkWorkspaces } from '../check-workspace-deps.mjs';

function createRepo({ web = {}, api = {}, lockPackages = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'riftroom-ws-'));
  const write = (path, data) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(data));
  };
  write('package.json', { name: 'riftroom', private: true, workspaces: ['apps/*', 'packages/*'], devDependencies: { typescript: '6.0.3' } });
  write('packages/contracts/package.json', { name: '@riftroom/contracts', version: '0.0.0', private: true, dependencies: { zod: '^4.6.7' } });
  write('apps/web/package.json', { name: '@riftroom/web', version: '0.0.0', private: true, dependencies: { '@riftroom/contracts': '*' }, devDependencies: { typescript: '6.0.3' }, ...web });
  write('apps/api/package.json', { name: '@riftroom/api', version: '0.0.0', private: true, dependencies: { '@riftroom/contracts': '*' }, ...api });
  write('package-lock.json', {
    lockfileVersion: 3,
    packages: {
      '': {},
      'apps/web': {},
      'apps/api': {},
      'packages/contracts': {},
      'node_modules/@riftroom/contracts': { resolved: 'packages/contracts', link: true },
      ...lockPackages,
    },
  });
  return root;
}

const withRepo = (options, fn) => {
  const root = createRepo(options);
  try {
    fn(checkWorkspaces(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('a consistent workspace graph has no problems', () => {
  withRepo({}, (problems) => assert.deepEqual(problems, []));
});

test('different versions of the same dependency are reported', () => {
  withRepo({ web: { devDependencies: { typescript: '7.0.2' } } }, (problems) => {
    assert.ok(problems.some((p) => p.startsWith('typescript is declared with different versions')));
  });
});

test('the unsupported workspace: protocol is reported', () => {
  withRepo({ api: { dependencies: { '@riftroom/contracts': 'workspace:*' } } }, (problems) => {
    assert.ok(problems.some((p) => p.includes('uses a protocol npm does not support')));
  });
});

test('an internal package resolved from the registry is reported (dependency confusion)', () => {
  withRepo(
    { lockPackages: { 'node_modules/@riftroom/contracts': { version: '1.0.0', resolved: 'https://registry.npmjs.org/@riftroom/contracts/-/contracts-1.0.0.tgz' } } },
    (problems) => assert.ok(problems.some((p) => p.includes('must link to the local workspace'))),
  );
});

test('an internal dependency on a missing workspace is reported', () => {
  withRepo({ web: { dependencies: { '@riftroom/ui': '*' } } }, (problems) => {
    assert.ok(problems.some((p) => p.includes('@riftroom/ui is not a workspace')));
  });
});
