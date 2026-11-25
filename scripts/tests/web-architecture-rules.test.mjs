// Proves that the web layer rule L8 in .dependency-cruiser.cjs catches real violations: React, React
// Router, TanStack Query and Zustand's React bindings only in app/** and presentation/**. npm rules
// need resolvable packages, so the fixture is copied to a temporary directory and given a
// node_modules with empty stand-in packages (node_modules is never committed).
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

const root = realpathSync(mkdtempSync(join(tmpdir(), 'riftroom-web-arch-')));
after(() => rmSync(root, { recursive: true, force: true }));
cpSync(fileURLToPath(new URL('./fixtures/web-arch', import.meta.url)), root, { recursive: true });

const standIn = (name, exports = { '.': './index.js' }) => {
  const dir = join(root, 'node_modules', name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', main: 'index.js', exports }));
  for (const file of Object.values(exports)) writeFileSync(join(dir, file), 'export {};\n');
};
standIn('react');
standIn('react-router');
standIn('zustand', { '.': './index.js', './vanilla': './vanilla.js' });

const { output } = await cruise(['apps'], {
  ...config.options,
  baseDir: root,
  validate: true,
  ruleSet: { forbidden: config.forbidden },
});
const RULE = 'web-react-only-in-app-and-presentation';
const hits = (from) => output.summary.violations.some((v) => v.rule.name === RULE && v.from === `apps/web/src/${from}`);

test('React in platform, shared or a module adapter is rejected (L8)', () => {
  assert.ok(hits('platform/storage/react-in-platform.ts'));
  assert.ok(hits('shared/react-in-shared.ts'));
  assert.ok(hits('modules/chat/infrastructure/react-in-adapter.ts'));
});

test('React Router and the Zustand React hook in application are rejected (L8)', () => {
  assert.ok(hits('modules/chat/application/router-in-application.ts'));
  assert.ok(hits('modules/chat/application/zustand-react-in-application.ts'));
});

test('zustand/vanilla in application, React and the router in presentation and app/ are allowed (L8)', () => {
  assert.ok(!hits('modules/chat/application/vanilla-store.ts'));
  assert.ok(!hits('modules/chat/presentation/ChatScreen.ts'));
  assert.ok(!hits('app/router/routes.ts'));
});
