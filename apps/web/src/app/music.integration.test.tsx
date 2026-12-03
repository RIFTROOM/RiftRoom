import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage, type KeyValueStorage } from '../platform/storage/key-value-storage';
import { waitForWorkspace } from '../test/workspace-ready';
import { AppRoot } from './AppRoot';
import { createDemoAdapters, fakePlaybackEngineLifecycle, type DemoAdapters } from './composition/adapters.demo';
import { createApp } from './composition/create-app';

/*
 * The Music module inside the app (Stage 4 PR D2): wired by the composition root, shown through the
 * Workspace's DockableSurface (and the mobile mini player), driven by the URL. Demo playback
 * session — nothing is audible.
 */

const stage = () => screen.getByRole('main', { name: 'Головна область' });
const dock = () => screen.getByRole('complementary', { name: 'Віджети' });
const nav = () => screen.getByRole('navigation', { name: 'Основна навігація' });
const surfaces = () => document.querySelectorAll('[data-playback-engine]');

async function renderApp(path: string, { storage = createMemoryStorage(), adapters = createDemoAdapters() }: { storage?: KeyValueStorage; adapters?: DemoAdapters } = {}) {
  const app = createApp({ apiBaseUrl: '' }, { adapters, history: { kind: 'memory', initialEntries: [path] }, overrides: { storage } });
  const view = render(<AppRoot app={app} />);
  await screen.findByRole('navigation', { name: 'Основна навігація' });
  return { app, view, engine: adapters.playbackSession, path: () => app.router.state.location.pathname };
}

describe('Music module in the Workspace', () => {
  it('/ — Music in the Dock with the demo track, plus the mobile mini player; exactly one surface', async () => {
    await renderApp('/');
    await waitForWorkspace({ dock: ['Музика'] });
    expect(within(dock()).getByText('Midnight Echo')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Міні-плеєр' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { name: 'Зараз грає' })).toHaveLength(1);
    expect(screen.queryAllByRole('heading', { name: 'Музика' })).toHaveLength(0);
    expect(surfaces()).toHaveLength(1);
  });

  it('/music deep link — Music in the Stage with the position and the queue, no mini player', async () => {
    const { engine } = await renderApp('/music');
    await waitForWorkspace({ stage: ['Музика'] });
    expect(within(stage()).getByText('2:48')).toBeTruthy();
    expect(within(stage()).getByRole('slider', { name: 'Позиція відтворення' }).getAttribute('aria-valuenow')).toBe('44');
    for (const title of ['Northern Lights', 'Тиша над Дніпром', 'Low Tide']) expect(within(stage()).getAllByText(title)).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Міні-плеєр' })).toBeNull();
    expect(stage().querySelector('[data-playback-engine]')?.getAttribute('data-playback-engine')).toBe(engine.id);
  });

  it('Stage → Dock keeps play / pause and "liked"', async () => {
    const user = userEvent.setup();
    const { app, engine, path } = await renderApp('/music');
    await user.click(await within(stage()).findByRole('button', { name: 'Відтворити' }));
    await user.click(within(stage()).getByRole('button', { name: 'Додати до вподобаного' }));
    await user.click(within(stage()).getByRole('button', { name: 'Згорнути музику' }));
    await waitFor(() => expect(path()).toBe('/'));
    expect(await within(dock()).findByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(within(dock()).getByRole('button', { name: 'Додати до вподобаного' }).getAttribute('aria-pressed')).toBe('true');
    expect(engine.getState().status).toBe('playing');
    expect(app.dependencies.music.store.getState().liked).toEqual({ t1: true });
  });

  it('Chat → Music → Chat: the Chat draft and the playback both survive', async () => {
    const user = userEvent.setup();
    const { app, engine, path } = await renderApp('/chat/c1');
    await user.type(await within(stage()).findByRole('textbox', { name: 'Повідомлення' }), 'о дев’ятій');
    await user.click(within(dock()).getByRole('button', { name: 'Відтворити' }));

    await user.click(within(dock()).getByRole('button', { name: 'Відкрити музику' }));
    await waitFor(() => expect(path()).toBe('/music'));
    await waitForWorkspace({ stage: ['Музика'] });
    expect(within(stage()).getByRole('button', { name: 'Пауза' })).toBeTruthy();

    await user.click(within(nav()).getByRole('link', { name: 'Чат' }));
    await waitFor(() => expect(path()).toBe('/chat/c1'));
    expect(((await within(stage()).findByRole('textbox', { name: 'Повідомлення' })) as HTMLTextAreaElement).value).toBe('о дев’ятій');
    expect(within(dock()).getByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(engine.getState().status).toBe('playing');
    app.dispose();
  });

  it('Back / Forward between Music and Chat restore the layouts; Music stays one surface', async () => {
    const { app } = await renderApp('/music');
    await act(() => app.router.navigate('/chat/c2'));
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    await act(() => app.router.navigate(-1));
    await waitForWorkspace({ stage: ['Музика'] });
    await act(() => app.router.navigate(1));
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    expect(surfaces()).toHaveLength(1);
    app.dispose();
  });

  it('rapid moves: one engine, never disposed, listeners match what is mounted', async () => {
    const created = fakePlaybackEngineLifecycle.created;
    const disposed = fakePlaybackEngineLifecycle.disposed;
    const adapters = createDemoAdapters();
    const { app, engine } = await renderApp('/', { adapters });
    await waitForWorkspace({ dock: ['Музика'] });
    const mounted = engine.subscriberCount;
    await act(async () => {
      for (const target of ['/music', '/chat/c1', '/music', '/', '/music', '/chat', '/']) void app.router.navigate(target);
      await app.router.navigate('/music');
    });
    await waitForWorkspace({ stage: ['Музика'] });
    expect(surfaces()).toHaveLength(1);
    expect(engine.subscriberCount).toBe(1); // only the Stage surface: no mini player while Music is in the Stage
    await act(() => app.router.navigate('/'));
    await waitForWorkspace({ dock: ['Музика'] });
    expect(engine.subscriberCount).toBe(mounted);
    expect(fakePlaybackEngineLifecycle.created - created).toBe(1);
    expect(fakePlaybackEngineLifecycle.disposed - disposed).toBe(0);
    app.dispose();
    expect(engine.disposed).toBe(true);
    expect(engine.subscriberCount).toBe(0);
  });

  it('a reload (a new app) gets a new session and lands on /music again; the old one is released', async () => {
    const storage = createMemoryStorage();
    const first = await renderApp('/music', { storage });
    first.view.unmount();
    expect(first.engine.subscriberCount).toBe(0);
    first.app.dispose();
    expect(first.engine.disposed).toBe(true);

    const second = await renderApp('/music', { storage });
    await waitForWorkspace({ stage: ['Музика'] });
    expect(second.engine.id).not.toBe(first.engine.id);
    expect(second.engine.getState()).toEqual({ status: 'paused', positionMs: 168_000 });
    expect(stage().querySelector('[data-playback-engine]')?.getAttribute('data-playback-engine')).toBe(second.engine.id);
    second.app.dispose();
  });

  it('one playback session drives every view: Now Playing, the mini player and the Music page agree; one engine', async () => {
    const user = userEvent.setup();
    const created = fakePlaybackEngineLifecycle.created;
    const { engine, path } = await renderApp('/');
    await waitForWorkspace({ dock: ['Музика'] });
    const nowPlaying = within(dock()).getByRole('region', { name: 'Зараз грає' });
    const mini = screen.getByRole('region', { name: 'Міні-плеєр' });
    await user.click(within(nowPlaying).getByRole('button', { name: 'Відтворити' }));
    // jsdom renders both (CSS decides which one shows): both follow the one session.
    expect(within(mini).getByRole('button', { name: 'Пауза' })).toBeTruthy();
    await user.click(within(mini).getByRole('button', { name: 'Пауза' }));
    expect(within(nowPlaying).getByRole('button', { name: 'Відтворити' })).toBeTruthy();
    await user.click(within(nowPlaying).getByRole('button', { name: 'Додати до вподобаного' }));

    await user.click(within(nowPlaying).getByRole('button', { name: 'Відкрити музику' }));
    await waitFor(() => expect(path()).toBe('/music'));
    await waitForWorkspace({ stage: ['Музика'] });
    const page = within(stage()).getByRole('region', { name: 'Музика' });
    expect(within(page).getByRole('button', { name: 'Додати до вподобаного' }).getAttribute('aria-pressed')).toBe('true');
    // The library's first shelf lists the liked track; previous / next are honestly unavailable.
    expect(within(page).getByRole('list', { name: 'Вподобане' }).textContent).toContain('Midnight Echo');
    for (const name of ['Попередній трек — незабаром', 'Наступний трек — незабаром']) expect((within(page).getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(page).getByRole('list', { name: 'Далі в черзі' }).textContent).toContain('Northern Lights');
    // Exactly one Music view and one engine; no Now Playing and no mini player beside the page.
    expect(surfaces()).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Зараз грає' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Міні-плеєр' })).toBeNull();
    expect(engine.disposed).toBe(false);
    expect(engine.subscriberCount).toBe(1);
    expect(fakePlaybackEngineLifecycle.created - created).toBe(1);
  });
});
