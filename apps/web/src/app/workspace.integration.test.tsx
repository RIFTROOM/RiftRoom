import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage, type KeyValueStorage } from '../platform/storage/key-value-storage';
import { waitForWorkspace } from '../test/workspace-ready';
import { AppRoot } from './AppRoot';
import { createApp } from './composition/create-app';
import { createDemoAdapters } from './composition/adapters.demo';

const stage = () => screen.getByRole('main', { name: 'Головна область' });
const dock = () => screen.getByRole('complementary', { name: 'Віджети' });
const nav = () => screen.getByRole('navigation', { name: 'Основна навігація' });

/** Renders the app at `path`; for Workspace routes, resolves once the lazy Workspace view is on screen. */
async function renderApp(path = '/', storage: KeyValueStorage = createMemoryStorage(), { workspace = true } = {}) {
  const app = createApp({ apiBaseUrl: '' }, { adapters: createDemoAdapters(), history: { kind: 'memory', initialEntries: [path] }, overrides: { storage } });
  const view = render(<AppRoot app={app} />);
  if (workspace) await screen.findByRole('complementary', { name: 'Віджети' });
  return { app, view, path: () => app.router.state.location.pathname };
}

/** Where each module is shown: exactly one place per module (WS-6). */
function placements(stageElement: HTMLElement, dockElement: HTMLElement) {
  const inStage = ['Чат', 'Музика'].filter((name) => within(stageElement).queryAllByRole('heading', { name }).length > 0);
  const inDock = ['Чат', 'Музика'].filter((name) => within(dockElement).queryAllByRole('heading', { name }).length > 0);
  for (const name of ['Чат', 'Музика']) expect(screen.getAllByRole('heading', { name })).toHaveLength(1);
  return { stage: inStage, dock: inDock };
}

describe('Workspace routes', () => {
  it('/ — WS-1: empty Stage with the Rift, Chat and Music in the Dock, "Головна" current', async () => {
    await renderApp('/');
    await waitForWorkspace({ dock: ['Чат', 'Музика'] });
    expect(stage().dataset.mode).toBe('empty');
    expect(document.querySelectorAll('[data-slot="workspace-background"] [data-slot="rift"]')).toHaveLength(1);
    expect(placements(stage(), dock())).toEqual({ stage: [], dock: ['Чат', 'Музика'] });
    expect(within(nav()).getByRole('link', { name: 'Головна' }).getAttribute('aria-current')).toBe('page');
  });

  it('/chat/c1 deep link — WS-2: Chat with the conversation in the Stage, Music alone in the Dock', async () => {
    await renderApp('/chat/c1');
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    expect(await within(stage()).findByText('Друга сторона просто космос. Зберемося ввечері в кімнаті?')).toBeTruthy();
    expect(placements(stage(), dock())).toEqual({ stage: ['Чат'], dock: ['Музика'] });
    // The Rift is the background of the whole Workspace: still there (once) behind the Chat.
    expect(document.querySelectorAll('[data-slot="workspace-background"] [data-slot="rift"]')).toHaveLength(1);
    const chatLink = within(nav()).getByRole('link', { name: 'Чат' });
    expect(chatLink.getAttribute('aria-current')).toBe('page');
    expect(within(nav()).getByRole('link', { name: 'Головна' }).getAttribute('aria-current')).toBeNull();
    await waitFor(() => expect(document.title).toBe('Чат · RIFTROOM'));
  });

  it('/music — WS-3: Music in the Stage, Chat alone in the Dock, no mini player', async () => {
    await renderApp('/music');
    await waitForWorkspace({ stage: ['Музика'], dock: ['Чат'] });
    expect(placements(stage(), dock())).toEqual({ stage: ['Музика'], dock: ['Чат'] });
    expect(screen.queryByRole('region', { name: 'Міні-плеєр' })).toBeNull();
    expect(within(nav()).getByRole('link', { name: 'Музика' }).getAttribute('aria-current')).toBe('page');
  });

  it.each(['/chat/bad%20id', '/chat/c1/extra', '/music/anything', '/rooms/x'])('%s — Not Found, not a stale layout', async (path) => {
    await renderApp(path, undefined, { workspace: false });
    expect(await screen.findByRole('heading', { level: 1, name: 'Сторінку не знайдено' })).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'Віджети' })).toBeNull();
  });

  it('/login and /register still work', async () => {
    await renderApp('/login', undefined, { workspace: false });
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
  });
});

describe('moving modules', () => {
  it('expand Chat, switch to Music, return Music — URL, layout, focus and announcement agree (WS-2, WS-4, WS-5)', async () => {
    const user = userEvent.setup();
    const { app, path } = await renderApp('/');
    await user.click(await within(dock()).findByRole('button', { name: 'Відкрити чат у головній області' }));
    await within(stage()).findByRole('heading', { name: 'Чат' });
    expect(path()).toBe('/chat');
    // Focus follows the module: its heading in the Stage (DESIGN §6); the Workspace announces the move.
    await waitFor(() => expect(document.activeElement).toBe(within(stage()).getByRole('heading', { name: 'Чат' })));
    expect(screen.getByTestId('workspace-announcer').textContent).toBe('Чат відкрито в головній області');
    expect(screen.getByTestId('route-announcer').textContent).toBe('');

    await user.click(await within(dock()).findByRole('button', { name: 'Відкрити музику в головній області' }));
    await waitForWorkspace({ stage: ['Музика'], dock: ['Чат'] });
    expect(path()).toBe('/music');
    expect(placements(stage(), dock())).toEqual({ stage: ['Музика'], dock: ['Чат'] });

    await user.click(within(stage()).getByRole('button', { name: 'Повернути музику на бічну панель' }));
    await waitFor(() => expect(path()).toBe('/'));
    await waitForWorkspace({ dock: ['Чат', 'Музика'] });
    expect(placements(stage(), dock())).toEqual({ stage: [], dock: ['Чат', 'Музика'] });
    expect(app.dependencies.workspace.store.getState().layout.showRift).toBe(true);
  });

  it('picking a conversation opens it in the Stage; switching conversations keeps focus where the user is', async () => {
    const user = userEvent.setup();
    const { path } = await renderApp('/');
    await user.click(await screen.findByRole('button', { name: /Марія Шевчук/ }));
    await waitFor(() => expect(path()).toBe('/chat/c2'));
    await within(stage()).findByText('Можемо ввечері зібратися в кімнаті', { selector: 'p' });

    const other = within(stage()).getByRole('button', { name: /Данило Кравець/ });
    await user.click(other);
    await waitFor(() => expect(path()).toBe('/chat/c3'));
    expect(document.activeElement).not.toBe(stage());
  });

  it('Back / Forward restore the previous layouts', async () => {
    const user = userEvent.setup();
    const { app } = await renderApp('/');
    await user.click(await within(dock()).findByRole('button', { name: 'Відкрити музику в головній області' }));
    await within(stage()).findByRole('heading', { name: 'Музика' });
    await act(() => app.router.navigate(-1));
    await waitFor(() => expect(stage().dataset.mode).toBe('empty'));
    await act(() => app.router.navigate(1));
    expect(await within(stage()).findByRole('heading', { name: 'Музика' })).toBeTruthy();
  });

  it('keyboard: Tab reaches the rail links and Enter opens Chat', async () => {
    const user = userEvent.setup();
    const { path } = await renderApp('/');
    const chatLink = await within(nav()).findByRole('link', { name: 'Чат' });
    for (let i = 0; i < 6 && document.activeElement !== chatLink; i++) await user.tab();
    expect(document.activeElement).toBe(chatLink);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(path()).toBe('/chat'));
  });
});

describe('preferences across reloads (WS-8)', () => {
  it('the URL decides the Stage; Chat reopens at the last conversation', async () => {
    const storage = createMemoryStorage();
    const first = await renderApp('/chat/c3', storage);
    await within(stage()).findByRole('heading', { name: 'Чат' });
    first.view.unmount();
    first.app.dispose();

    const second = await renderApp('/', storage);
    await within(dock()).findByRole('heading', { name: 'Чат' });
    expect(second.path()).toBe('/');
    expect(stage().dataset.mode).toBe('empty');
    expect(within(nav()).getByRole('link', { name: 'Чат' }).getAttribute('href')).toBe('/chat/c3');
  });

  it('corrupted stored preferences do not break the Workspace', async () => {
    const storage = createMemoryStorage({ 'workspace.layout': '{not json' });
    const { app } = await renderApp('/', storage);
    expect(await within(dock()).findByRole('heading', { name: 'Чат' })).toBeTruthy();
    expect(app.dependencies.workspace.store.getState().preferencesStatus).toBe('corrupted');
    expect(storage.get('workspace.layout')).toBeNull();
  });
});
