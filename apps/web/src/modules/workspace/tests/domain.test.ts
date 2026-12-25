import { describe, expect, it } from 'vitest';
import { CHAT_AND_MUSIC } from './fixtures';
import { createDockableRegistry } from '../domain/dockable';
import { computeLayout, defaultLayout, layoutViolations, type WorkspaceLayout } from '../domain/layout';
import { DEFAULT_PREFERENCES, PREFERENCES_VERSION, rememberSurface, sanitizePreferences } from '../domain/preferences';
import { dockableSurface, EMPTY_SURFACE, parseSurfacePath, sameSurface, surfacePath, type ActiveSurface } from '../domain/surface';
import { planOpen, planReturn } from '../domain/transitions';

const registry = createDockableRegistry(CHAT_AND_MUSIC);
const layoutOf = (surface: ActiveSurface): WorkspaceLayout => {
  const result = computeLayout(surface, registry);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

describe('dockable registry', () => {
  it('orders the Dock by dockOrder (Chat on top), whatever the registration order', () => {
    expect(registry.all.map((d) => d.id)).toEqual(['chat', 'music']);
  });

  it('rejects a misconfiguration at composition time', () => {
    const chat = CHAT_AND_MUSIC[1]!;
    expect(() => createDockableRegistry([chat, { ...chat }])).toThrow(/duplicate dockable id/);
    expect(() => createDockableRegistry([chat, { id: 'x', dockOrder: 2, basePath: '/chat' }])).toThrow(/duplicate base path/);
    expect(() => createDockableRegistry([{ id: 'x', dockOrder: 0, basePath: '/login' }])).toThrow(/invalid base path/);
    expect(() => createDockableRegistry([{ id: 'x', dockOrder: 0, basePath: '/Bad Path' as '/x' }])).toThrow(/invalid base path/);
    expect(() => createDockableRegistry([{ id: 'x', dockOrder: 0, basePath: '/x', param: '1bad' }])).toThrow(/parameter name/);
    expect(() => createDockableRegistry([{ id: 'x', dockOrder: Number.NaN, basePath: '/x' }])).toThrow(/dock order/);
  });
});

describe('surface ↔ path (the URL is the source of truth)', () => {
  it.each([
    ['/', EMPTY_SURFACE],
    ['/chat', dockableSurface('chat')],
    ['/chat/', dockableSurface('chat')],
    ['/chat/c1', dockableSurface('chat', 'c1')],
    ['/chat/c1?x=1#y', dockableSurface('chat', 'c1')],
    ['/music', dockableSurface('music')],
  ])('%s → a valid surface', (path, surface) => {
    expect(parseSurfacePath(path, registry)).toEqual(surface);
  });

  it.each(['/login', '/rooms/x', '/chat/c1/extra', '/music/anything', '/chat/%E0%A4%A', '/chat/has space', `/chat/${'x'.repeat(65)}`])(
    '%s is not a Workspace surface',
    (path) => {
      expect(parseSurfacePath(path, registry)).toBeNull();
    },
  );

  it('round-trips every surface to one canonical path', () => {
    for (const surface of [EMPTY_SURFACE, dockableSurface('chat'), dockableSurface('chat', 'c-2_x'), dockableSurface('music')]) {
      const path = surfacePath(surface, registry);
      expect(path).not.toBeNull();
      expect(parseSurfacePath(path as string, registry)).toEqual(surface);
    }
    expect(surfacePath(dockableSurface('music', 'x'), registry)).toBeNull();
    expect(surfacePath(dockableSurface('rooms'), registry)).toBeNull();
  });

  it('compares surfaces by value', () => {
    expect(sameSurface(dockableSurface('chat', 'c1'), dockableSurface('chat', 'c1'))).toBe(true);
    expect(sameSurface(dockableSurface('chat', 'c1'), dockableSurface('chat', 'c2'))).toBe(false);
    expect(sameSurface(EMPTY_SURFACE, { kind: 'empty' })).toBe(true);
    expect(sameSurface(null, EMPTY_SURFACE)).toBe(false);
  });
});

describe('computeLayout', () => {
  it('WS-1 default: nothing in the Stage, Chat over Music in the Dock', () => {
    expect(defaultLayout(registry)).toEqual({
      stage: { kind: 'empty' },
      dock: [
        { id: 'chat', placement: 'dock-shared' },
        { id: 'music', placement: 'dock-shared' },
      ],
    });
  });

  it('WS-2: Chat in the Stage, Music alone in the Dock (full height)', () => {
    expect(layoutOf(dockableSurface('chat', 'c1'))).toEqual({
      stage: { kind: 'dockable', id: 'chat', param: 'c1' },
      dock: [{ id: 'music', placement: 'dock-full' }],
    });
  });

  it('WS-3: Music in the Stage, Chat alone in the Dock', () => {
    expect(layoutOf(dockableSurface('music'))).toEqual({
      stage: { kind: 'dockable', id: 'music', param: null },
      dock: [{ id: 'chat', placement: 'dock-full' }],
    });
  });

  it('refuses impossible surfaces instead of producing an invalid layout', () => {
    expect(computeLayout(dockableSurface('rooms'), registry)).toEqual({ ok: false, error: 'unknown-dockable' });
    expect(computeLayout(dockableSurface('music', 'x'), registry)).toEqual({ ok: false, error: 'invalid-param' });
    expect(computeLayout(dockableSurface('chat', 'bad id'), registry)).toEqual({ ok: false, error: 'invalid-param' });
  });

  it('is deterministic and returns plain serialisable data', () => {
    const surface = dockableSurface('chat', 'c1');
    expect(layoutOf(surface)).toEqual(layoutOf(surface));
    expect(JSON.parse(JSON.stringify(layoutOf(surface)))).toEqual(layoutOf(surface));
  });

  it('holds every invariant for every reachable surface and every sequence of moves (WS-4, WS-5, WS-6)', () => {
    const surfaces = [EMPTY_SURFACE, dockableSurface('chat'), dockableSurface('chat', 'c1'), dockableSurface('chat', 'c2'), dockableSurface('music')];
    // All sequences of three moves: open / switch / return, in any order.
    for (const a of surfaces) for (const b of surfaces) for (const c of surfaces) {
      for (const surface of [a, b, c]) expect(layoutViolations(layoutOf(surface), registry)).toEqual([]);
    }
    // A module is in exactly one place, the Stage holds at most one.
    for (const surface of surfaces) {
      const layout = layoutOf(surface);
      const places = [...layout.dock.map((slot) => slot.id), ...(layout.stage.kind === 'dockable' ? [layout.stage.id] : [])];
      expect(places.toSorted()).toEqual(['chat', 'music']);
    }
  });

  it('the invariant checker catches broken layouts (so the test above means something)', () => {
    const twice: WorkspaceLayout = { stage: { kind: 'dockable', id: 'chat', param: null }, dock: [{ id: 'chat', placement: 'dock-full' }] };
    expect(layoutViolations(twice, registry)).toContain('a module is in the Dock and the Stage at once');
    const lost: WorkspaceLayout = { stage: { kind: 'empty' }, dock: [{ id: 'chat', placement: 'dock-full' }] };
    expect(layoutViolations(lost, registry)).toContain('module "music" is nowhere');
    const reversed: WorkspaceLayout = { stage: { kind: 'empty' }, dock: [{ id: 'music', placement: 'dock-shared' }, { id: 'chat', placement: 'dock-shared' }] };
    expect(layoutViolations(reversed, registry)).toContain('the Dock is not in the fixed order');
  });
});

describe('transitions', () => {
  it('open: explicit parameter, else the remembered one, else the base route', () => {
    const preferences = { version: PREFERENCES_VERSION, lastParams: { chat: 'c3' } } as const;
    expect(planOpen(registry, 'chat', { param: 'c1', preferences })).toEqual({ ok: true, value: dockableSurface('chat', 'c1') });
    expect(planOpen(registry, 'chat', { preferences })).toEqual({ ok: true, value: dockableSurface('chat', 'c3') });
    expect(planOpen(registry, 'chat', { param: null, preferences })).toEqual({ ok: true, value: dockableSurface('chat') });
    expect(planOpen(registry, 'music', { preferences })).toEqual({ ok: true, value: dockableSurface('music') });
  });

  it('open: refuses unknown modules and invalid parameters', () => {
    expect(planOpen(registry, 'rooms')).toEqual({ ok: false, error: 'unknown-dockable' });
    expect(planOpen(registry, 'music', { param: 'x' })).toEqual({ ok: false, error: 'invalid-param' });
    expect(planOpen(registry, 'chat', { param: '../etc' })).toEqual({ ok: false, error: 'invalid-param' });
  });

  it('return: only the module in the Stage can return; the Stage becomes empty', () => {
    expect(planReturn(dockableSurface('chat', 'c1'), 'chat')).toEqual({ ok: true, value: EMPTY_SURFACE });
    expect(planReturn(dockableSurface('chat'), 'music')).toEqual({ ok: false, error: 'not-in-stage' });
    expect(planReturn(EMPTY_SURFACE, 'chat')).toEqual({ ok: false, error: 'not-in-stage' });
    expect(planReturn(null, 'chat')).toEqual({ ok: false, error: 'not-in-stage' });
  });
});

describe('preferences', () => {
  it('valid data pass; invalid entries are dropped one by one', () => {
    expect(sanitizePreferences({ version: 1, lastParams: { chat: 'c2' } }, registry)).toEqual({
      preferences: { version: 1, lastParams: { chat: 'c2' } },
      issue: 'none',
    });
    expect(sanitizePreferences({ version: 1, lastParams: { chat: 'bad id', music: 'x', rooms: 'r1', chat2: 5 } }, registry)).toEqual({
      preferences: DEFAULT_PREFERENCES,
      issue: 'entries-dropped',
    });
  });

  it.each([
    [null, 'empty'],
    [undefined, 'empty'],
    ['{"version":1}', 'invalid-shape'],
    [42, 'invalid-shape'],
    [[], 'invalid-shape'],
    [{ lastParams: {} }, 'unknown-version'],
    [{ version: 2, lastParams: { chat: 'c1' } }, 'unknown-version'],
    [{ version: '1', lastParams: {} }, 'unknown-version'],
    [{ version: 1, lastParams: [] }, 'invalid-shape'],
    [{ version: 1, lastParams: null }, 'invalid-shape'],
  ])('%j → safe defaults (%s)', (raw, issue) => {
    expect(sanitizePreferences(raw, registry)).toEqual({ preferences: DEFAULT_PREFERENCES, issue });
  });

  it('remembers only parameters of modules that take one, without changing other entries', () => {
    const remembered = rememberSurface(DEFAULT_PREFERENCES, dockableSurface('chat', 'c1'), registry);
    expect(remembered).toEqual({ version: 1, lastParams: { chat: 'c1' } });
    expect(rememberSurface(remembered, dockableSurface('chat', 'c1'), registry)).toBe(remembered);
    expect(rememberSurface(remembered, dockableSurface('music'), registry)).toBe(remembered);
    expect(rememberSurface(remembered, EMPTY_SURFACE, registry)).toBe(remembered);
    expect(rememberSurface(remembered, dockableSurface('chat'), registry)).toBe(remembered);
  });

  it('a module whose parameter is a section of its page always opens at the beginning', () => {
    const sections = createDockableRegistry([{ id: 'music', dockOrder: 0, basePath: '/music', param: 'view', rememberParam: false }]);
    expect(rememberSurface(DEFAULT_PREFERENCES, dockableSurface('music', 'queue'), sections)).toBe(DEFAULT_PREFERENCES);
    // …whatever an older version of the app has stored.
    expect(sanitizePreferences({ version: 1, lastParams: { music: 'queue' } }, sections)).toEqual({ preferences: DEFAULT_PREFERENCES, issue: 'entries-dropped' });
  });
});
