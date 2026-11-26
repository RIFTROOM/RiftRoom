import { Profiler } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../platform/storage/key-value-storage';
import { waitForWorkspace } from '../test/workspace-ready';
import { AppRoot } from './AppRoot';
import { createApp, type RiftroomApp } from './composition/create-app';
import { createDemoAdapters, fakePlaybackEngineLifecycle, type FakePlaybackEngine } from './composition/adapters.demo';

const stage = () => screen.getByRole('main', { name: 'Головна область' });
const dock = () => screen.getByRole('complementary', { name: 'Віджети' });
const announcer = () => screen.getByTestId('workspace-announcer');

/** The demo playback session of each test app (the app itself only sees the port). */
const engines = new WeakMap<RiftroomApp, FakePlaybackEngine>();
const engineOf = (app: RiftroomApp): FakePlaybackEngine => {
  const engine = engines.get(app);
  if (!engine) throw new Error('not a test app');
  return engine;
};

function createTestApp(path = '/') {
  const adapters = createDemoAdapters();
  const app = createApp({ apiBaseUrl: '' }, { adapters, history: { kind: 'memory', initialEntries: [path] }, overrides: { storage: createMemoryStorage() } });
  engines.set(app, adapters.playbackSession);
  return app;
}

const liked = (app: RiftroomApp) => Object.keys(app.dependencies.music.store.getState().liked);

async function renderApp(app: RiftroomApp = createTestApp()) {
  const view = render(<AppRoot app={app} />);
  await screen.findByRole('complementary', { name: 'Віджети' });
  return { app, view, path: () => app.router.state.location.pathname };
}

const composer = () => within(stage()).getByRole('textbox', { name: 'Повідомлення' });

describe('Chat keeps its state across moves (it remounts — ADR-0006)', () => {
  it('a draft typed in the Stage survives returning to the Dock and reopening; drafts are per conversation', async () => {
    const user = userEvent.setup();
    const { path } = await renderApp(createTestApp('/chat/c1'));
    await user.type(await within(stage()).findByRole('textbox', { name: 'Повідомлення' }), 'Привіт, о дев’ятій?');

    await user.click(within(stage()).getByRole('button', { name: 'Повернути чат на бічну панель' }));
    await waitFor(() => expect(path()).toBe('/'));
    expect(within(stage()).queryByRole('textbox', { name: 'Повідомлення' })).toBeNull();

    // Reopening without a target goes back to the last conversation (preferences) — and its draft.
    await user.click(await within(dock()).findByRole('button', { name: 'Відкрити чат у головній області' }));
    await waitFor(() => expect(path()).toBe('/chat/c1'));
    expect((await within(stage()).findByRole('textbox', { name: 'Повідомлення' }) as HTMLTextAreaElement).value).toBe('Привіт, о дев’ятій?');

    // Another conversation: its own (empty) draft, URL and selection agree.
    await user.click(within(stage()).getByRole('button', { name: /Марія Шевчук/ }));
    await waitFor(() => expect(path()).toBe('/chat/c2'));
    expect(within(stage()).getByRole('button', { name: /Марія Шевчук/ }).getAttribute('aria-current')).toBe('true');
    expect((composer() as HTMLTextAreaElement).value).toBe('');
    await user.click(within(stage()).getByRole('button', { name: /Олексій Коваль/ }));
    await waitFor(() => expect(path()).toBe('/chat/c1'));
    expect((composer() as HTMLTextAreaElement).value).toBe('Привіт, о дев’ятій?');
  });

  it('the search text survives moving Chat between the Dock and the Stage', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.type(await within(dock()).findByRole('searchbox', { name: 'Пошук розмов' }), 'Марія');
    await user.click(within(dock()).getByRole('button', { name: 'Відкрити чат у головній області' }));
    expect(((await within(stage()).findByRole('searchbox', { name: 'Пошук розмов' })) as HTMLInputElement).value).toBe('Марія');
  });
});

describe('Music keeps its state; the fake engine lives outside React', () => {
  it('play / like / progress survive Dock → Stage → Dock; one engine, never recreated or disposed by moves', async () => {
    const user = userEvent.setup();
    const created = fakePlaybackEngineLifecycle.created;
    const disposed = fakePlaybackEngineLifecycle.disposed;
    const app = createTestApp('/');
    const engine = engineOf(app);
    const { path } = await renderApp(app);

    await user.click(await within(dock()).findByRole('button', { name: 'Відтворити' }));
    await user.click(within(dock()).getByRole('button', { name: 'Додати до вподобаного' }));
    expect(engine.getState().status).toBe('playing');
    expect(liked(app)).toEqual(['t1']);

    await user.click(within(dock()).getByRole('button', { name: 'Відкрити музику в головній області' }));
    await waitFor(() => expect(path()).toBe('/music'));
    expect(await within(stage()).findByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(within(stage()).getByRole('button', { name: 'Додати до вподобаного' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(stage()).getByRole('slider', { name: 'Позиція відтворення' }).getAttribute('aria-valuenow')).toBe('44');

    await user.click(within(stage()).getByRole('button', { name: 'Повернути музику на бічну панель' }));
    await waitFor(() => expect(path()).toBe('/'));
    expect(await within(dock()).findByRole('button', { name: 'Пауза' })).toBeTruthy();

    // Several more moves, including Back / Forward.
    for (const target of ['/music', '/chat/c2', '/music', '/']) await act(() => app.router.navigate(target));
    await act(() => app.router.navigate(-1));
    await act(() => app.router.navigate(1));

    expect(app.dependencies.music.playbackSessionId).toBe(engine.id);
    expect(fakePlaybackEngineLifecycle.created - created).toBe(1);
    expect(fakePlaybackEngineLifecycle.disposed - disposed).toBe(0);
    expect(engine.disposed).toBe(false);
    expect(document.querySelectorAll(`[data-playback-engine="${engine.id}"]`)).toHaveLength(1);
    expect(engine.getState()).toEqual({ status: 'playing', positionMs: 168_000 });
    expect(liked(app)).toEqual(['t1']);

    app.dispose();
    expect(engine.disposed).toBe(true);
    expect(fakePlaybackEngineLifecycle.disposed - disposed).toBe(1);
  });
});

describe('lifecycle', () => {
  it('no leaked subscriptions: subscribers match what is mounted, zero after unmount; a remount of the whole app restores everything', async () => {
    const user = userEvent.setup();
    const app = createTestApp('/');
    const engine = engineOf(app);
    const first = await renderApp(app);
    // Both Music consumers (Dock widget + mobile mini player) must be mounted before counting.
    await waitForWorkspace({ dock: ['Чат', 'Музика'] });
    const mounted = engine.subscriberCount; // widget + mobile mini player (CSS decides which shows)
    expect(mounted).toBe(2);
    expect(mounted).toBeGreaterThan(0);

    await user.click(within(dock()).getByRole('button', { name: 'Відтворити' }));
    for (let i = 0; i < 5; i++) {
      await act(() => app.router.navigate('/music'));
      await act(() => app.router.navigate('/'));
    }
    expect(engine.subscriberCount).toBe(mounted);

    first.view.unmount();
    expect(engine.subscriberCount).toBe(0);
    expect(engine.disposed).toBe(false);

    // The same app (services outside React) mounted again: state is still there.
    await renderApp(app);
    await waitForWorkspace({ dock: ['Чат', 'Музика'] });
    expect(within(dock()).getByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(engine.subscriberCount).toBe(mounted);
    app.dispose();
  });

  it('rapid successive navigations settle on the last URL with a valid layout and one copy of each module', async () => {
    const app = createTestApp('/');
    await renderApp(app);
    await act(async () => {
      void app.router.navigate('/chat');
      void app.router.navigate('/music');
      void app.router.navigate('/chat/c3');
      await app.router.navigate('/music');
    });
    await waitFor(() => expect(within(stage()).getByRole('heading', { name: 'Музика' })).toBeTruthy());
    expect(app.dependencies.workspace.store.getState().layout.stage).toEqual({ kind: 'dockable', id: 'music', param: null });
    for (const name of ['Чат', 'Музика']) expect(screen.getAllByRole('heading', { name })).toHaveLength(1);
  });

  it('a move re-renders the Workspace a bounded number of times', async () => {
    const app = createTestApp('/');
    let commits = 0;
    render(
      <Profiler id="app" onRender={() => (commits += 1)}>
        <AppRoot app={app} />
      </Profiler>,
    );
    // Everything lazy must have settled, or its late commits would be counted as part of the move.
    await waitForWorkspace({ dock: ['Чат', 'Музика'] });
    commits = 0;
    await act(() => app.router.navigate('/music'));
    await waitForWorkspace({ stage: ['Музика'], dock: ['Чат'] });
    // Measured 5 commits for one move (router navigation states, the Workspace store update, the
    // widgets settling). The bound guards against render loops, it is not a performance budget.
    expect(commits).toBeLessThanOrEqual(6);
  });
});

describe('focus and announcements', () => {
  it('opening moves focus to the module heading in the Stage; returning moves it back to its heading in the Dock', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(await within(dock()).findByRole('button', { name: 'Відкрити музику в головній області' }));
    await waitFor(() => expect(document.activeElement).toBe(within(stage()).getByRole('heading', { name: 'Музика' })));
    expect(announcer().textContent).toBe('Музику відкрито в головній області');

    await user.click(await within(dock()).findByRole('button', { name: 'Відкрити чат у головній області' }));
    await waitFor(() => expect(document.activeElement).toBe(within(stage()).getByRole('heading', { name: 'Чат' })));
    expect(announcer().textContent).toBe('Чат відкрито в головній області. Музику повернуто на бічну панель');

    await user.click(within(stage()).getByRole('button', { name: 'Повернути чат на бічну панель' }));
    await waitFor(() => expect(document.activeElement).toBe(within(dock()).getByRole('heading', { name: 'Чат' })));
    expect(announcer().textContent).toBe('Чат повернуто на бічну панель');
  });

  it('first load and switching conversations do not move focus', async () => {
    const user = userEvent.setup();
    await renderApp(createTestApp('/chat/c1'));
    expect(document.activeElement).toBe(document.body);
    const other = within(stage()).getByRole('button', { name: /Данило Кравець/ });
    await user.click(other);
    await waitFor(() => expect(within(stage()).getByRole('button', { name: /Данило Кравець/ }).getAttribute('aria-current')).toBe('true'));
    expect(document.activeElement?.closest('h2')).toBeNull();
    expect(announcer().textContent).toBe('');
  });
});
