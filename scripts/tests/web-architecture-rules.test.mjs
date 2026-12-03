// Proves that the web rules in .dependency-cruiser.cjs catch real violations: L8 (React, React Router,
// TanStack Query and Zustand's React bindings only in app/** and presentation/**), F2 / F7 (allowed
// dependencies between modules), F3b (module factories only from the composition root), F9 (demo
// adapters) and L4 (npm allowlist of application code). npm rules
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
standIn('lodash');
standIn('@riftroom/contracts');

const { output } = await cruise(['apps'], {
  ...config.options,
  baseDir: root,
  validate: true,
  ruleSet: { forbidden: config.forbidden },
});
const RULE = 'web-react-only-in-app-and-presentation';
const hitsRule = (rule, from) => output.summary.violations.some((v) => v.rule.name === rule && v.from === `apps/web/src/${from}`);
const hits = (from) => hitsRule(RULE, from);
const rulesFrom = (from) => output.summary.violations.filter((v) => v.from === `apps/web/src/${from}`).map((v) => v.rule.name);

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

test('F2: only the allowed module dependencies (through index.ts)', () => {
  assert.ok(hitsRule('web-module-allowlist-social', 'modules/social/application/to-rooms.ts'));
  // Auth (Stage 4.6) is a leaf: it imports no other module.
  assert.ok(hitsRule('web-module-allowlist-auth', 'modules/auth/application/to-chat.ts'));
  assert.ok(hitsRule('web-unknown-module', 'modules/radio/to-music.ts'));
  assert.deepEqual(rulesFrom('modules/chat/to-allowed-modules.ts'), []);
  // Chat → Workspace is forbidden too: the dependency runs only through the composition root.
  assert.ok(hitsRule('web-module-allowlist-chat', 'modules/chat/presentation/to-workspace.ts'));
  assert.ok(hitsRule('web-module-allowlist-music', 'modules/music/presentation/to-workspace.ts'));
  assert.deepEqual(rulesFrom('modules/workspace/index.ts'), []);
});

test('F7: the Workspace imports no other module', () => {
  assert.ok(hitsRule('workspace-not-to-modules', 'modules/workspace/application/to-chat.ts'));
});

test('F3b: module factories and adapter indexes only from app/composition and own tests', () => {
  assert.ok(hitsRule('web-module-factory-only-from-composition', 'app/router/to-module-factory.ts'));
  assert.ok(hitsRule('web-module-factory-only-own-tests', 'modules/music/tests/foreign-factory.test.ts'));
  assert.deepEqual(rulesFrom('app/composition/create-app.ts'), []);
  assert.deepEqual(rulesFrom('app/router/to-module-index.ts'), []);
  assert.deepEqual(rulesFrom('modules/chat/tests/factory.test.ts'), []);
});

test('F9: demo adapters only from adapters.demo.ts, never to the app or network adapters', () => {
  assert.ok(hitsRule('web-demo-adapters-only-from-adapters-demo', 'app/composition/demo-leak.ts'));
  assert.ok(hitsRule('web-demo-adapters-not-to-app-or-network', 'modules/chat/infrastructure/demo/to-network.ts'));
  assert.ok(hitsRule('web-demo-adapters-not-to-app-or-network', 'modules/chat/infrastructure/demo/to-app.ts'));
  assert.deepEqual(rulesFrom('app/composition/adapters.demo.ts'), []);
  assert.deepEqual(rulesFrom('modules/chat/infrastructure/demo/index.ts'), []);
});

test('L4: application code uses only zustand/vanilla and @riftroom/contracts from npm', () => {
  assert.ok(hitsRule('web-application-npm-allowlist', 'modules/chat/application/uses-lodash.ts'));
  assert.ok(hitsRule('web-application-npm-allowlist', 'modules/chat/application/router-in-application.ts'));
  assert.ok(!hitsRule('web-application-npm-allowlist', 'modules/chat/application/vanilla-store.ts'));
  assert.ok(!hitsRule('web-application-npm-allowlist', 'modules/chat/application/uses-contracts.ts'));
});
