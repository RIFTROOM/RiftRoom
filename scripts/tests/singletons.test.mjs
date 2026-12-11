// Proves that scripts/check-singletons.mjs (rule F6) finds a second client and a client outside the composition root,
// and lets definitions, comments, strings, methods and tests through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { checkSingletons } from '../check-singletons.mjs';

const fixture = fileURLToPath(new URL('./fixtures/singletons', import.meta.url));
const repository = fileURLToPath(new URL('../..', import.meta.url));

test('violations are found: a second call in the composition, a call in a screen', () => {
  assert.deepEqual(checkSingletons(fixture).toSorted(), [
    'apps/web/src/app/composition/twice.ts: createRealtimeClient() is called 2 times — once per composition (rule F6)',
    'apps/web/src/modules/chat/presentation/ChatSurface.tsx: createRealtimeClient() may be called only in apps/web/src/app/composition/ (rule F6)',
  ]);
});

test('the repository itself has one RealtimeClient and one ServerClock, created by the composition root', () => {
  assert.deepEqual(checkSingletons(repository), []);
});
