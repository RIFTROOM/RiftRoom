import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage, type KeyValueStorage } from '../platform/storage/key-value-storage';
import { PANEL_HEADING, waitForWorkspace } from '../test/workspace-ready';
import { AppRoot } from './AppRoot';
import { createApp } from './composition/create-app';
import { createDemoAdapters } from './composition/adapters.demo';

const stage = () => screen.getByRole('main', { name: 'Головна область' });
/** The context panel (the Dock's place in the D-15 app shell), when there is one. */
const panel = () => screen.queryByRole('complementary', { name: 'Віджети' });
const dock = () => screen.getByRole('complementary', { name: 'Віджети' });
const nav = () => screen.getByRole('navigation', { name: 'Основна навігація' });

/** Renders the app at `path`; for Workspace routes, resolves once the lazy Workspace view is on screen. */
async function renderApp(path = '/', storage: KeyValueStorage = createMemoryStorage(), { workspace = true } = {}) {
  const app = createApp({ apiBaseUrl: '' }, { adapters: createDemoAdapters(), history: { kind: 'memory', initialEntries: [path] }, overrides: { storage } });
  const view = render(<AppRoot app={app} />);
  if (workspace) await screen.findByRole('navigation', { name: 'Основна навігація' });
  return { app, view, path: () => app.router.state.location.pathname };
}

/**
 * Where each module is shown — never in two places (WS-6). In the D-15 app shell the context panel
 * shows Music (Now Playing) and Friends Activity (not a module); Chat outside the main area lives
 * behind its sidebar link.
 */
function placements() {
  const inStage = ['Чат', 'Музика'].filter((name) => within(stage()).queryAllByRole('heading', { name }).length > 0);
  const region = panel();
  // In the panel Music is the compact Now Playing (redesign 3/3): its heading is "Зараз грає".
  const inPanel = region ? (['Чат', 'Музика'] as const).filter((name) => within(region).queryAllByRole('heading', { name: PANEL_HEADING[name] }).length > 0) : [];
  for (const name of ['Чат', 'Музика', 'Зараз грає']) expect(screen.queryAllByRole('heading', { name }).length).toBeLessThanOrEqual(1);
  // Never the page and Now Playing at once.
  expect(screen.queryAllByRole('heading', { name: 'Музика' }).length + screen.queryAllByRole('heading', { name: 'Зараз грає' }).length).toBeLessThanOrEqual(1);
  return { stage: inStage, panel: inPanel };
}

describe('Workspace routes', () => {
  it('/ — WS-1: Home (the Feed) in the main area, Now Playing in the context panel, "Головна" current; no Rift, no canvas', async () => {
    await renderApp('/');
    await waitForWorkspace({ dock: ['Музика'] });
    expect(stage().dataset.mode).toBe('home');
    expect(within(stage()).getByRole('feed', { name: 'Стрічка' })).toBeTruthy();
    expect(placements()).toEqual({ stage: [], panel: ['Музика'] });
    expect(document.querySelector('[data-slot="rift"]')).toBeNull();
    expect(document.querySelector('canvas')).toBeNull();
    expect(within(nav()).getByRole('link', { name: 'Головна' }).getAttribute('aria-current')).toBe('page');
  });

  it('/chat/c1 deep link — WS-2: Chat with the conversation in the Stage, Music alone in the Dock', async () => {
    await renderApp('/chat/c1');
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    expect(await within(stage()).findByText('Друга сторона просто космос. Зберемося ввечері в кімнаті?')).toBeTruthy();
    expect(placements()).toEqual({ stage: ['Чат'], panel: ['Музика'] });
    expect(within(stage()).queryByRole('feed')).toBeNull();
    const chatLink = within(nav()).getByRole('link', { name: 'Чат' });
    expect(chatLink.getAttribute('aria-current')).toBe('page');
    expect(within(nav()).getByRole('link', { name: 'Головна' }).getAttribute('aria-current')).toBeNull();
    await waitFor(() => expect(document.title).toBe('Чат · RIFTROOM'));
  });

  it('/music — WS-3: Music is the open page; the context panel keeps only Friends Activity; no mini player', async () => {
    await renderApp('/music');
    await waitForWorkspace({ stage: ['Музика'] });
    expect(placements()).toEqual({ stage: ['Музика'], panel: [] });
    expect(within(dock()).getByRole('heading', { level: 2, name: 'Друзі зараз' })).toBeTruthy();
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
    await user.click(await within(nav()).findByRole('link', { name: 'Чат' }));
    await within(stage()).findByRole('heading', { name: 'Чат' });
    expect(path()).toBe('/chat');
    // Focus follows the module: its heading in the Stage (DESIGN §6); the Workspace announces the move.
    await waitFor(() => expect(document.activeElement).toBe(within(stage()).getByRole('heading', { name: 'Чат' })));
    expect(screen.getByTestId('workspace-announcer').textContent).toBe('Чат відкрито');
    expect(screen.getByTestId('route-announcer').textContent).toBe('');

    await user.click(await within(dock()).findByRole('button', { name: 'Відкрити музику' }));
    await waitForWorkspace({ stage: ['Музика'] });
    expect(path()).toBe('/music');
    expect(placements()).toEqual({ stage: ['Музика'], panel: [] });

    await user.click(within(stage()).getByRole('button', { name: 'Згорнути музику' }));
    await waitFor(() => expect(path()).toBe('/'));
    await waitForWorkspace({ dock: ['Музика'] });
    expect(placements()).toEqual({ stage: [], panel: ['Музика'] });
    expect(app.dependencies.workspace.store.getState().layout.showRift).toBe(true);
  });

  it('picking a conversation opens it in the Stage; switching conversations keeps focus where the user is', async () => {
    const user = userEvent.setup();
    const { path } = await renderApp('/chat');
    await user.click(await within(stage()).findByRole('button', { name: /Марія Шевчук/ }));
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
    await user.click(await within(dock()).findByRole('button', { name: 'Відкрити музику' }));
    await within(stage()).findByRole('heading', { name: 'Музика' });
    await act(() => app.router.navigate(-1));
    await waitFor(() => expect(stage().dataset.mode).toBe('home'));
    await act(() => app.router.navigate(1));
    expect(await within(stage()).findByRole('heading', { name: 'Музика' })).toBeTruthy();
  });

  it('keyboard: Tab reaches the rail links and Enter opens Chat', async () => {
    const user = userEvent.setup();
    const { path } = await renderApp('/');
    const chatLink = await within(nav()).findByRole('link', { name: 'Чат' });
    for (let i = 0; i < 8 && document.activeElement !== chatLink; i++) await user.tab();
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
    await waitForWorkspace({ dock: ['Музика'] });
    expect(second.path()).toBe('/');
    expect(stage().dataset.mode).toBe('home');
    expect(within(nav()).getByRole('link', { name: 'Чат' }).getAttribute('href')).toBe('/chat/c3');
  });

  it('corrupted stored preferences do not break the Workspace', async () => {
    const storage = createMemoryStorage({ 'workspace.layout': '{not json' });
    const { app } = await renderApp('/', storage);
    expect(await within(dock()).findByRole('heading', { name: 'Зараз грає' })).toBeTruthy();
    expect(app.dependencies.workspace.store.getState().preferencesStatus).toBe('corrupted');
    expect(storage.get('workspace.layout')).toBeNull();
  });
});
