import { describe, expect, it } from 'vitest';
import { createMemoryLayoutPreferences, createMemorySurfaceNavigator } from '../infrastructure/index';
import { CHAT_AND_MUSIC } from './fixtures';
import { createWorkspaceModule } from '../workspace.module';
import { layoutViolations } from '../domain/layout';
import type { StoredPreferences } from '../application/ports/layout-preferences.port';

function setup(initialPath = '/', stored?: StoredPreferences) {
  const navigator = createMemorySurfaceNavigator(initialPath);
  const preferences = createMemoryLayoutPreferences(stored);
  const workspace = createWorkspaceModule({ dockables: CHAT_AND_MUSIC, navigator, preferences });
  const state = () => workspace.store.getState();
  const placement = () => {
    const { layout } = state();
    return { stage: layout.stage.kind === 'dockable' ? layout.stage.id : 'empty', dock: layout.dock.map((slot) => `${slot.id}:${slot.placement}`) };
  };
  return { navigator, preferences, workspace, state, placement, useCases: workspace.useCases };
}

describe('Workspace use cases (in-memory navigator and preferences)', () => {
  it('starts from the URL: deep link /chat/c2 puts Chat in the Stage', () => {
    const { placement, state } = setup('/chat/c2');
    expect(placement()).toEqual({ stage: 'chat', dock: ['music:dock-full'] });
    expect(state().layout.stage).toEqual({ kind: 'dockable', id: 'chat', param: 'c2' });
  });

  it('open Chat, switch to Music, return Music: WS-2 → WS-4 → WS-5, URL and layout agree', () => {
    const { useCases, navigator, placement, workspace } = setup('/');
    expect(placement()).toEqual({ stage: 'empty', dock: ['chat:dock-shared', 'music:dock-shared'] });

    expect(useCases.openInStage('chat')).toEqual({ ok: true, value: '/chat' });
    expect(navigator.currentPath()).toBe('/chat');
    expect(placement()).toEqual({ stage: 'chat', dock: ['music:dock-full'] });

    useCases.openInStage('music');
    expect(navigator.currentPath()).toBe('/music');
    expect(placement()).toEqual({ stage: 'music', dock: ['chat:dock-full'] });

    expect(useCases.returnToDock('music')).toEqual({ ok: true, value: '/' });
    expect(navigator.currentPath()).toBe('/');
    expect(placement()).toEqual({ stage: 'empty', dock: ['chat:dock-shared', 'music:dock-shared'] });
    expect(layoutViolations(workspace.store.getState().layout, workspace.registry)).toEqual([]);
  });

  it('return from Chat; a module that is not in the Stage cannot be returned', () => {
    const { useCases, navigator, placement } = setup('/chat/c1');
    expect(useCases.returnToDock('music')).toEqual({ ok: false, error: 'not-in-stage' });
    expect(navigator.currentPath()).toBe('/chat/c1');
    expect(useCases.returnToDock('chat')).toEqual({ ok: true, value: '/' });
    expect(placement().stage).toBe('empty');
  });

  it('Back / Forward re-derive the layout from the URL', () => {
    const { useCases, navigator, placement } = setup('/');
    useCases.openInStage('chat', 'c1');
    useCases.openInStage('music');
    navigator.back();
    expect(placement()).toEqual({ stage: 'chat', dock: ['music:dock-full'] });
    navigator.back();
    expect(placement().stage).toBe('empty');
    navigator.forward();
    expect(placement().stage).toBe('chat');
  });

  it('reopens Chat at the last conversation (preferences), without touching the current URL', () => {
    const first = setup('/chat/c3');
    expect(first.preferences.stored).toEqual({ status: 'found', value: { version: 1, lastParams: { chat: 'c3' } } });

    // Reload at "/" with what the previous session stored.
    const second = setup('/', first.preferences.stored);
    expect(second.navigator.currentPath()).toBe('/');
    expect(second.placement().stage).toBe('empty');
    expect(second.useCases.stagePath('chat')).toEqual({ ok: true, value: '/chat/c3' });
    second.useCases.openInStage('chat');
    expect(second.navigator.currentPath()).toBe('/chat/c3');
  });

  it('opening the module already in the Stage does not add a history entry', () => {
    const { useCases, navigator } = setup('/music');
    useCases.openInStage('music');
    expect(navigator.entries).toEqual(['/music']);
  });

  it('refuses invalid opens without navigating', () => {
    const { useCases, navigator } = setup('/');
    expect(useCases.openInStage('rooms')).toEqual({ ok: false, error: 'unknown-dockable' });
    expect(useCases.openInStage('music', 'x')).toEqual({ ok: false, error: 'invalid-param' });
    expect(navigator.entries).toEqual(['/']);
  });

  it('outside the Workspace (Auth, Not Found) the last valid layout is kept', () => {
    const { navigator, placement, state } = setup('/music');
    navigator.navigate('/login');
    expect(state().surface).toBeNull();
    expect(placement().stage).toBe('music');
    navigator.navigate('/chat/bad id');
    expect(state().surface).toBeNull();
    expect(placement().stage).toBe('music');
  });

  it('corrupted or unknown-version preferences fall back to defaults and are removed', () => {
    const corrupted = setup('/', { status: 'corrupted' });
    expect(corrupted.state().preferencesStatus).toBe('corrupted');
    expect(corrupted.preferences.stored).toEqual({ status: 'missing' });

    const future = setup('/', { status: 'found', value: { version: 9, lastParams: { chat: 'c1' } } });
    expect(future.state().preferencesStatus).toBe('unknown-version');
    expect(future.state().preferences.lastParams).toEqual({});
    expect(future.preferences.stored).toEqual({ status: 'missing' });
  });

  it('drops invalid entries and rewrites the cleaned preferences', () => {
    const { state, preferences } = setup('/', { status: 'found', value: { version: 1, lastParams: { chat: 'c2', rooms: 'r1' } } });
    expect(state().preferencesStatus).toBe('entries-dropped');
    expect(preferences.stored).toEqual({ status: 'found', value: { version: 1, lastParams: { chat: 'c2' } } });
  });

  it('unavailable storage: the Workspace still works with defaults', () => {
    const { state, useCases, placement } = setup('/', { status: 'unavailable' });
    expect(state().preferencesStatus).toBe('unavailable');
    useCases.openInStage('chat', 'c1');
    expect(placement().stage).toBe('chat');
  });

  it('reset: forgets the preferences and shows the default Workspace', () => {
    const { useCases, navigator, preferences, placement, state } = setup('/chat/c1');
    useCases.resetLayout();
    expect(preferences.stored).toEqual({ status: 'missing' });
    expect(state().preferences.lastParams).toEqual({});
    expect(navigator.currentPath()).toBe('/');
    expect(placement().stage).toBe('empty');
  });

  it('home: back to WS-1 from any surface; no extra entry when already there', () => {
    const { useCases, navigator } = setup('/music');
    useCases.goHome();
    expect(navigator.currentPath()).toBe('/');
    useCases.goHome();
    expect(navigator.entries).toEqual(['/music', '/']);
  });

  it('dispose() stops following the navigator', () => {
    const { workspace, navigator, placement } = setup('/');
    workspace.dispose();
    navigator.navigate('/music');
    expect(placement().stage).toBe('empty');
  });
});
