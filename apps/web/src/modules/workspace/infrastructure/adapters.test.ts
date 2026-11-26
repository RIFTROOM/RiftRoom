import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { describeLayoutPreferencesContract, describeSurfaceNavigatorContract } from '../tests/port-contracts';
import { createMemoryLayoutPreferences, createMemorySurfaceNavigator, createRouterSurfaceNavigator, createStorageLayoutPreferences } from './index';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const routes = [{ path: '/', children: [{ index: true }, { path: 'chat/:id?' }, { path: 'music' }] }];

describeSurfaceNavigatorContract('in-memory', (initial) => {
  const port = createMemorySurfaceNavigator(initial);
  return { port, back: () => port.back() };
});

describeSurfaceNavigatorContract(
  'React Router',
  (initial) => {
    const router = createMemoryRouter(routes, { initialEntries: [initial] });
    return { port: createRouterSurfaceNavigator(router), back: () => router.navigate(-1) };
  },
  tick,
);

/** A KeyValueStorage like the app's (platform/storage), in memory. */
function memoryKeyValue() {
  const values = new Map<string, string>();
  return {
    values,
    get: (key: string) => values.get(key) ?? null,
    set: (key: string, value: string) => void values.set(key, value),
    remove: (key: string) => void values.delete(key),
  };
}

describeLayoutPreferencesContract('in-memory', () => createMemoryLayoutPreferences());
describeLayoutPreferencesContract('app storage (JSON)', () => createStorageLayoutPreferences(memoryKeyValue()));

const fail = () => {
  throw new DOMException('denied', 'SecurityError');
};

describe('storage layout preferences — failure modes', () => {
  it('stores versioned JSON under one key', () => {
    const storage = memoryKeyValue();
    createStorageLayoutPreferences(storage).write({ version: 1, lastParams: { chat: 'c1' } });
    expect([...storage.values.entries()]).toEqual([['workspace.layout', '{"version":1,"lastParams":{"chat":"c1"}}']]);
  });

  it('reports corrupted JSON instead of throwing', () => {
    const storage = memoryKeyValue();
    storage.set('workspace.layout', '{"version":1,');
    expect(createStorageLayoutPreferences(storage).read()).toEqual({ status: 'corrupted' });
  });

  it('survives a storage that throws on every call', () => {
    const port = createStorageLayoutPreferences({ get: fail, set: fail, remove: fail });
    expect(port.read()).toEqual({ status: 'unavailable' });
    expect(() => port.write({ version: 1, lastParams: {} })).not.toThrow();
    expect(() => port.clear()).not.toThrow();
  });
});

describe('router navigator', () => {
  it('ignores router updates that do not change the location (loading states)', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/'] });
    const port = createRouterSurfaceNavigator(router);
    const seen: string[] = [];
    port.subscribe((path) => seen.push(path));
    port.navigate('/music');
    await tick();
    port.navigate('/music', { replace: true });
    await tick();
    expect(seen).toEqual(['/music']);
  });
});
