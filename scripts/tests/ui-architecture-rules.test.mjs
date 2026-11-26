// Proves that the @riftroom/ui (G5), Storybook (G9) and Rift-isolation rules in .dependency-cruiser.cjs
// catch real violations. npm rules need resolvable packages, so the fixture is copied to a temporary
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

const STAND_IN_PACKAGES = ['react', 'clsx', '@radix-ui/react-slot', '@nestjs/common', 'lodash', 'three', '@react-three/fiber', '@storybook/react-vite'];

// realpath: on macOS tmpdir() is a symlink (/var -> /private/var), which dependency-cruiser rejects as baseDir.
const root = realpathSync(mkdtempSync(join(tmpdir(), 'riftroom-ui-arch-')));
after(() => rmSync(root, { recursive: true, force: true }));
cpSync(fileURLToPath(new URL('./fixtures/ui-arch', import.meta.url)), root, { recursive: true });
for (const name of STAND_IN_PACKAGES) {
  const dir = join(root, 'node_modules', name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', main: 'index.js' }));
  writeFileSync(join(dir, 'index.js'), 'export {};\n');
}

const { output } = await cruise(['apps', 'packages'], {
  ...config.options,
  baseDir: root,
  validate: true,
  ruleSet: { forbidden: config.forbidden },
});
const violations = output.summary.violations.map((v) => ({ rule: v.rule.name, from: v.from, to: v.to }));
const rulesFrom = (from) => violations.filter((v) => v.from === from).map((v) => v.rule);
const UI = 'packages/ui/src';

test('ui -> application import is rejected (G5, G1)', () => {
  assert.ok(rulesFrom(`${UI}/to-app.ts`).includes('ui-not-to-apps-or-contracts'));
  assert.ok(rulesFrom(`${UI}/to-app.ts`).includes('packages-not-to-apps'));
});

test('ui -> @riftroom/contracts import is rejected (G5)', () => {
  assert.ok(rulesFrom(`${UI}/to-contracts.ts`).includes('ui-not-to-apps-or-contracts'));
});

test('backend library in ui is rejected (G5 allowlist)', () => {
  assert.ok(rulesFrom(`${UI}/to-backend.ts`).includes('ui-npm-allowlist'));
});

test('declared but not allow-listed npm package in ui is rejected (G5 allowlist)', () => {
  assert.ok(rulesFrom(`${UI}/to-unlisted.ts`).includes('ui-npm-allowlist'));
});

test('Node built-in in ui source is rejected, but allowed in ui tests (G5)', () => {
  assert.ok(rulesFrom(`${UI}/to-node.ts`).includes('ui-no-node-builtins'));
  assert.deepEqual(rulesFrom(`${UI}/allowed.test.ts`), []);
});

test('React, Radix and Tailwind utilities are allowed in ui', () => {
  assert.deepEqual(rulesFrom(`${UI}/allowed.ts`), []);
});

test('Three.js outside packages/ui/src/rift is rejected; inside rift it is allowed', () => {
  assert.ok(rulesFrom(`${UI}/three-outside-rift.ts`).includes('ui-three-only-in-rift'));
  assert.deepEqual(rulesFrom(`${UI}/rift/index.ts`), []);
});

test('main ui entry importing the 3D entry statically is rejected; a dynamic import() is allowed', () => {
  assert.ok(rulesFrom(`${UI}/entry-to-rift.ts`).includes('ui-main-entry-not-to-rift'));
  assert.ok(!rulesFrom(`${UI}/dynamic-to-rift.ts`).includes('ui-main-entry-not-to-rift'));
});

test('Storybook in production code is rejected: npm package and apps/storybook (G9)', () => {
  assert.ok(rulesFrom(`${UI}/to-storybook.ts`).includes('no-storybook-in-production'));
  assert.ok(rulesFrom('apps/web/src/app/stories-import.ts').includes('no-storybook-in-production'));
});

test('every violation fixture file is detected (no silent pass)', () => {
  const offenders = new Set(violations.map((v) => v.from));
  for (const file of ['to-app', 'to-contracts', 'to-backend', 'to-unlisted', 'to-node', 'three-outside-rift', 'entry-to-rift', 'to-storybook']) {
    assert.ok(offenders.has(`${UI}/${file}.ts`), file);
  }
});
