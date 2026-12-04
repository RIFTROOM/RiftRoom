// Proves that the dependency-cruiser rules in .dependency-cruiser.cjs actually catch violations,
// not merely pass on a codebase that has nothing to violate yet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { cruise } from 'dependency-cruiser';

const require = createRequire(import.meta.url);
const config = require('../../.dependency-cruiser.cjs');
const fixtureRoot = resolve(fileURLToPath(new URL('./fixtures/arch', import.meta.url)));

const { output } = await cruise(['apps'], {
  ...config.options,
  baseDir: fixtureRoot,
  validate: true,
  ruleSet: { forbidden: config.forbidden },
});
const violations = output.summary.violations.map((v) => ({ rule: v.rule.name, from: v.from, to: v.to }));

const has = (rule, from, to) => violations.some((v) => v.rule === rule && v.from === from && (!to || v.to === to));
const ruleHits = (from, to) => violations.filter((v) => v.from === from && v.to === to).map((v) => v.rule);

test('domain -> infrastructure import is rejected (L1)', () => {
  assert.ok(
    has(
      'domain-not-to-outer-layers',
      'apps/web/src/modules/chat/domain/message.ts',
      'apps/web/src/modules/chat/infrastructure/http/chat-http-api.ts',
    ),
  );
});

test('application -> concrete adapter import is rejected (L3)', () => {
  assert.ok(has('application-not-to-adapters', 'apps/web/src/modules/chat/application/send-message.ts'));
});

test('module -> composition root import is rejected (F3a)', () => {
  assert.ok(
    has(
      'modules-not-to-app',
      'apps/web/src/modules/chat/infrastructure/http/chat-http-api.ts',
      'apps/web/src/app/composition/create-app.ts',
    ),
  );
});

test('composition root -> module adapter import is allowed (direction app -> modules)', () => {
  assert.deepEqual(
    ruleHits(
      'apps/web/src/app/composition/create-app.ts',
      'apps/web/src/modules/chat/infrastructure/http/chat-http-api.ts',
    ).filter((rule) => rule !== 'no-circular'),
    [],
  );
});

test('deep import into another web module is rejected, the public index.ts is allowed (F1)', () => {
  assert.ok(
    has(
      'web-no-deep-module-imports',
      'apps/web/src/modules/rooms/application/join-room.ts',
      'apps/web/src/modules/music/application/tracks.ts',
    ),
  );
  assert.deepEqual(ruleHits('apps/web/src/modules/rooms/application/join-room.ts', 'apps/web/src/modules/music/index.ts'), []);
});

test('deep import into another api module is rejected, the public index.ts is allowed (B1)', () => {
  assert.ok(
    has(
      'api-no-deep-module-imports',
      'apps/api/src/modules/rooms/application/invite.ts',
      'apps/api/src/modules/social/application/are-friends.ts',
    ),
  );
  // B1 lets the public index.ts through; a value import of it in application code is B2's business (since Stage 6.2).
  assert.deepEqual(ruleHits('apps/api/src/modules/rooms/application/invite.ts', 'apps/api/src/modules/social/index.ts'), [
    'api-module-index-in-application-types-only',
  ]);
});

test('circular dependency is rejected (G7)', () => {
  const track = 'apps/web/src/modules/music/domain/track.ts';
  const queue = 'apps/web/src/modules/music/domain/queue.ts';
  // dependency-cruiser reports a cycle once, on whichever edge closes it.
  assert.ok(has('no-circular', track, queue) || has('no-circular', queue, track));
});

test('platform -> business module import is rejected (F5)', () => {
  assert.ok(has('platform-not-to-modules-or-app', 'apps/web/src/platform/http/client.ts'));
});

test('build-output exclusion does not hide npm packages that resolve into their own dist/', () => {
  const exclude = new RegExp(config.options.exclude.path);
  assert.ok(exclude.test('apps/web/dist/assets/index.js'));
  assert.ok(exclude.test('packages/contracts/dist/index.js'));
  assert.ok(exclude.test('apps/storybook/storybook-static/assets/iframe.js'));
  // Regression: a broad '(^|/)dist/' pattern dropped node_modules/rxjs/dist/... and hid phantom imports (G8).
  assert.ok(!exclude.test('node_modules/rxjs/dist/types/index.d.ts'));
});
