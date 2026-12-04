// Contract suites of the Workspace ports (rule L7): every adapter of a port must pass the same
// suite. Test-only code — imported by *.test.ts files, never by the app.
import { describe, expect, it } from 'vitest';
import type { LayoutPreferencesPort } from '../application/ports/layout-preferences.port';
import type { SurfaceNavigatorPort } from '../application/ports/surface-navigator.port';

/** `create(initialPath)` returns a fresh adapter; `settle` waits for async routers. */
export function describeSurfaceNavigatorContract(
  name: string,
  create: (initialPath: string) => { port: SurfaceNavigatorPort; back: () => void | Promise<void> },
  settle: () => Promise<void> = async () => {},
) {
  describe(`SurfaceNavigatorPort contract — ${name}`, () => {
    it('reports the current path', () => {
      expect(create('/chat/c1').port.currentPath()).toBe('/chat/c1');
    });

    it('push: notifies subscribers once with the new path', async () => {
      const { port } = create('/');
      const seen: string[] = [];
      port.subscribe((path) => seen.push(path));
      port.navigate('/music');
      await settle();
      expect(port.currentPath()).toBe('/music');
      expect(seen).toEqual(['/music']);
    });

    it('history: Back returns to the previous path and notifies', async () => {
      const { port, back } = create('/');
      port.navigate('/chat');
      await settle();
      const seen: string[] = [];
      port.subscribe((path) => seen.push(path));
      await back();
      await settle();
      expect(port.currentPath()).toBe('/');
      expect(seen).toEqual(['/']);
    });

    it('unsubscribe stops notifications', async () => {
      const { port } = create('/');
      const seen: string[] = [];
      const unsubscribe = port.subscribe((path) => seen.push(path));
      unsubscribe();
      port.navigate('/music');
      await settle();
      expect(seen).toEqual([]);
    });
  });
}

/** `create()` returns a fresh, empty adapter. */
export function describeLayoutPreferencesContract(name: string, create: () => LayoutPreferencesPort) {
  describe(`LayoutPreferencesPort contract — ${name}`, () => {
    it('starts empty, stores and returns preferences, clears them', () => {
      const port = create();
      expect(port.read()).toEqual({ status: 'missing' });
      port.write({ version: 1, lastParams: { chat: 'c1' } });
      expect(port.read()).toEqual({ status: 'found', value: { version: 1, lastParams: { chat: 'c1' } } });
      port.clear();
      expect(port.read()).toEqual({ status: 'missing' });
    });

    it('returns a copy: mutating what was read does not change the stored value', () => {
      const port = create();
      port.write({ version: 1, lastParams: { chat: 'c1' } });
      const read = port.read();
      if (read.status === 'found') (read.value as { lastParams: Record<string, string> }).lastParams.chat = 'changed';
      expect(port.read()).toEqual({ status: 'found', value: { version: 1, lastParams: { chat: 'c1' } } });
    });
  });
}
