// Rule F9c: the production build of apps/web refuses demo adapters unless VITE_APP_MODE=demo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forbidDemoAdapters, isDemoAdapterModule } from '../../apps/web/tooling/forbid-demo-adapters.ts';

const context = { error: (message) => { throw new Error(message); } };
const demoFile = '/repo/apps/web/src/modules/chat/infrastructure/demo/index.ts';

test('recognises demo adapter modules only', () => {
  assert.ok(isDemoAdapterModule(demoFile));
  assert.ok(isDemoAdapterModule('C:\\repo\\apps\\web\\src\\modules\\chat\\infrastructure\\demo\\data.ts'));
  assert.ok(!isDemoAdapterModule('/repo/apps/web/src/modules/chat/infrastructure/http/chat-http-api.ts'));
  assert.ok(!isDemoAdapterModule('/repo/apps/web/src/app/demo/workspace-preview.ts'));
});

test('a regular production build fails on a demo adapter', () => {
  const plugin = forbidDemoAdapters();
  plugin.configResolved({ mode: 'production', env: {} });
  assert.throws(() => plugin.load.call(context, demoFile), /F9: demo adapter/);
  assert.equal(plugin.load.call(context, '/repo/apps/web/src/main.tsx'), null);
});

test('the demo build (vite build --mode demo, or VITE_APP_MODE=demo) may include demo adapters', () => {
  for (const config of [{ mode: 'demo', env: {} }, { mode: 'production', env: { VITE_APP_MODE: 'demo' } }]) {
    const plugin = forbidDemoAdapters();
    plugin.configResolved(config);
    assert.equal(plugin.load.call(context, demoFile), null);
  }
});
