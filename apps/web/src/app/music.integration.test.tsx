import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage, type KeyValueStorage } from '../platform/storage/key-value-storage';
import { probePlayer } from '../test/player-probe';
import { waitForWorkspace } from '../test/workspace-ready';
import { AppRoot } from './AppRoot';
import { createTestAdapters, silentDriverLifecycle } from '../test/demo/adapters';
import { createApp } from './composition/create-app';

/*
 * The Music module inside the app: wired by the composition root, shown through the Workspace's DockableSurface (and the
 * player at the bottom of every page), driven by the URL. The demo: a real engine and queue, a driver that makes no sound.
 */

const stage = () => screen.getByRole('main', { name: 'Головна область' });
const dock = () => screen.getByRole('complementary', { name: 'Віджети' });
const nav = () => screen.getByRole('navigation', { name: 'Основна навігація' });
const player = () => within(screen.getByRole('region', { name: 'Плеєр' }));
const sections = () => within(screen.getAllByRole('navigation', { name: 'Розділи музики' })[0]!);
const surfaces = () => document.querySelectorAll('[data-playback-engine]');
const view = () => within(stage()).getAllByRole('heading', { level: 3 })[0]!;
const rows = () => within(within(stage()).getByRole('list', { name: 'Треки' })).getAllByRole('listitem').map((row) => row.querySelector('b')!.textContent);

async function renderApp(path: string, { storage = createMemoryStorage(), signedOut = false }: { storage?: KeyValueStorage; signedOut?: boolean } = {}) {
  const adapters = createTestAdapters({ sessionStorage: createMemoryStorage(), authLatencyMs: 0, ticking: false });
  const { open: _open, ...closed } = adapters.music;
  const app = createApp({ apiBaseUrl: '' }, { adapters: signedOut ? { ...adapters, music: closed } : adapters, history: { kind: 'memory', initialEntries: [path] }, overrides: { storage } });
  const probe = probePlayer(app);
  const rendered = render(<AppRoot app={app} />);
  await screen.findByRole('navigation', { name: 'Основна навігація' });
  return { app, rendered, probe, music: app.dependencies.music, user: userEvent.setup(), path: () => app.router.state.location.pathname };
}

describe('Music module in the Workspace', () => {
  it('/ — Music docked is the player with its track; exactly one surface', async () => {
    await renderApp('/');
    await waitForWorkspace();
    expect(player().getByText('Midnight Echo')).toBeTruthy();
    expect(within(dock()).queryByText('Midnight Echo')).toBeNull();
    expect(screen.queryAllByRole('heading', { name: 'Музика' })).toHaveLength(0);
    expect(surfaces()).toHaveLength(1);
  });

  it('/music — a page of its own: no Dock and no second player beside it, the global navigation and the account stay', async () => {
    const { music } = await renderApp('/music');
    await waitForWorkspace({ stage: ['Музика'] });
    expect(player().getByRole('slider', { name: 'Позиція відтворення' }).getAttribute('aria-valuetext')).toBe('2:48 з 6:21');
    expect(screen.queryByRole('complementary', { name: 'Віджети' })).toBeNull();
    expect(screen.getAllByRole('region', { name: 'Плеєр' })).toHaveLength(1);
    expect(within(nav()).getByRole('link', { name: 'Музика' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav()).getByRole('link', { name: 'Чат' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Увійти/ })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(surfaces()).toHaveLength(1);
    expect(surfaces()[0]!.getAttribute('data-playback-engine')).toBe(music.player.engineId);
  });

  it('Stage → Dock keeps play / pause and "liked"', async () => {
    const { music, user, path } = await renderApp('/music');
    await waitForWorkspace({ stage: ['Музика'] });
    await user.click(player().getByRole('button', { name: 'Відтворити' }));
    await user.click(player().getByRole('button', { name: 'Додати до улюблених' }));
    await user.click(screen.getByRole('button', { name: 'Згорнути музику' }));
    await waitFor(() => expect(path()).toBe('/'));
    expect(await player().findByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(player().getByRole('button', { name: 'Додати до улюблених' }).getAttribute('aria-pressed')).toBe('true');
    expect(music.player.getState().phase).toBe('playing');
    expect(music.store.getState().liked).toMatchObject({ t1: true });
  });

  it('Chat → Music → Chat: the Chat draft and the playback both survive', async () => {
    const { app, music, user, path } = await renderApp('/chat/c1');
    await user.type(await within(stage()).findByRole('textbox', { name: 'Повідомлення' }), 'о дев’ятій');
    await user.click(player().getByRole('button', { name: 'Відтворити' }));

    await user.click(within(nav()).getByRole('link', { name: 'Музика' }));
    await waitFor(() => expect(path()).toBe('/music'));
    await waitForWorkspace({ stage: ['Музика'] });
    expect(player().getByRole('button', { name: 'Пауза' })).toBeTruthy();

    await user.click(within(nav()).getByRole('link', { name: 'Чат' }));
    await waitFor(() => expect(path()).toBe('/chat/c1'));
    expect(((await within(stage()).findByRole('textbox', { name: 'Повідомлення' })) as HTMLTextAreaElement).value).toBe('о дев’ятій');
    expect(player().getByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(music.player.getState().phase).toBe('playing');
    app.dispose();
  });

  it('Back / Forward between Music and Chat restore the layouts; Music stays one surface', async () => {
    const { app } = await renderApp('/music');
    await act(() => app.router.navigate('/chat/c2'));
    await waitForWorkspace({ stage: ['Чат'] });
    await act(() => app.router.navigate(-1));
    await waitForWorkspace({ stage: ['Музика'] });
    await act(() => app.router.navigate(1));
    await waitForWorkspace({ stage: ['Чат'] });
    expect(surfaces()).toHaveLength(1);
    app.dispose();
  });

  it('rapid moves: one player that is never stopped, listeners match what is mounted', async () => {
    const { created, disposed } = silentDriverLifecycle;
    const { app, probe, user } = await renderApp('/');
    await waitForWorkspace();
    await user.click(player().getByRole('button', { name: 'Відтворити' }));
    const mounted = probe.subscribers();
    expect(mounted).toBeGreaterThan(0);
    await act(async () => {
      for (const target of ['/music', '/chat/c1', '/music/library', '/', '/music', '/chat', '/']) void app.router.navigate(target);
      await app.router.navigate('/music');
    });
    await waitForWorkspace({ stage: ['Музика'] });
    expect(surfaces()).toHaveLength(1);
    await act(() => app.router.navigate('/'));
    await waitForWorkspace();
    expect(probe.subscribers()).toBe(mounted);
    expect(silentDriverLifecycle.created - created).toBe(1);
    expect(silentDriverLifecycle.disposed - disposed).toBe(0);
    app.dispose();
    expect(silentDriverLifecycle.disposed - disposed).toBe(1);
  });

  it('a reload (a new app) gets a new player and lands on the same view, paused', async () => {
    const storage = createMemoryStorage();
    const first = await renderApp('/music/queue', { storage });
    first.rendered.unmount();
    expect(first.probe.subscribers()).toBe(0);
    first.app.dispose();

    const second = await renderApp('/music/queue', { storage });
    await waitForWorkspace({ stage: ['Музика'] });
    expect(second.music.player.engineId).not.toBe(first.music.player.engineId);
    expect(second.music.player.getState()).toMatchObject({ wantsPlay: false, positionMs: 168_000 });
    expect(view().textContent).toBe('Черга');
    second.app.dispose();
  });

  it('the player is the same on every page: its buttons open the views of Music from anywhere', async () => {
    const { created } = silentDriverLifecycle;
    const { user, path } = await renderApp('/chat/c1');
    await waitForWorkspace({ stage: ['Чат'] });
    await user.click(player().getByRole('button', { name: 'Відтворити' }));
    await user.click(player().getByRole('button', { name: 'Додати до улюблених' }));
    await user.click(player().getByRole('button', { name: 'Черга' }));
    await waitFor(() => expect(path()).toBe('/music/queue'));
    await waitForWorkspace({ stage: ['Музика'] });
    expect(view().textContent).toBe('Черга');
    expect(player().getByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(player().getByRole('button', { name: 'Додати до улюблених' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(sections().getByRole('link', { name: 'Улюблені' }));
    expect(rows()).toContain('Midnight Echo');
    expect(silentDriverLifecycle.created - created).toBe(1);
  });

  it('the cover behind the app is one and stays while the pages change', async () => {
    const { app, user } = await renderApp('/');
    await waitForWorkspace();
    const backdrop = document.querySelector('[data-slot="app-backdrop"]')!;
    expect(backdrop.querySelector('img')).toBeNull(); // nothing has been played yet
    await user.click(player().getByRole('button', { name: 'Відтворити' }));
    const cover = await waitFor(() => {
      const image = backdrop.querySelector('img');
      expect(image).not.toBeNull();
      return image;
    });
    for (const path of ['/music', '/chat/c1', '/login', '/']) {
      await act(() => app.router.navigate(path));
      expect(document.querySelector('[data-slot="app-backdrop"]')).toBe(backdrop);
      expect(backdrop.querySelector('img')).toBe(cover);
    }
  });
});

describe('the Music page', () => {
  it('home: the pick of the day, covers and what was played last; "listen" plays the pick', async () => {
    const { music, user, path } = await renderApp('/music');
    await waitForWorkspace({ stage: ['Музика'] });
    const main = within(stage());
    expect(await main.findByRole('list', { name: 'Для тебе' })).toBeTruthy();
    const pick = view().textContent!;
    const covers = within(main.getByRole('list', { name: 'Для тебе' })).getAllByRole('listitem').map((tile) => tile.querySelector('b')!.textContent);
    expect(new Set([pick, ...covers]).size).toBe(6);
    expect(within(main.getByRole('list', { name: 'Нещодавно прослухані' })).getAllByRole('listitem')).toHaveLength(3);
    await user.click(main.getByRole('button', { name: /^Слухати/ }));
    expect(player().getByText(pick)).toBeTruthy();
    await waitFor(() => expect(music.player.getState().phase).toBe('playing'));
    await user.click(main.getByRole('link', { name: 'Усі треки' }));
    expect(path()).toBe('/music/library');
  });

  it('sections: the address, the current link and the focus on the name of the view; an unknown one is home', async () => {
    const { app, user, path } = await renderApp('/music/anything');
    await waitForWorkspace({ stage: ['Музика'] });
    expect(sections().getByRole('link', { name: 'Головна' }).getAttribute('aria-current')).toBe('page');
    await user.click(sections().getByRole('link', { name: 'Медіатека' }));
    expect(path()).toBe('/music/library');
    expect(sections().getByRole('link', { name: 'Медіатека' }).getAttribute('aria-current')).toBe('page');
    expect(document.activeElement).toBe(within(stage()).getByRole('heading', { level: 3, name: 'Медіатека' }));
    expect(rows()).toHaveLength(8);
    // "Music" in the global navigation always leads to the front page.
    expect(within(nav()).getByRole('link', { name: 'Музика' }).getAttribute('href')).toBe('/music');
    app.dispose();
  });

  it('a press on a row plays the list from there; on the row that plays — pauses', async () => {
    const { music, user } = await renderApp('/music/library');
    await waitForWorkspace({ stage: ['Музика'] });
    await user.click(await within(stage()).findByRole('button', { name: /^Відтворити: Low Tide/ }));
    expect(player().getByText('Low Tide')).toBeTruthy();
    const row = await within(stage()).findByRole('button', { name: /^Пауза: Low Tide/ });
    expect(row.getAttribute('aria-current')).toBe('true');
    await user.click(row);
    expect(music.player.getState().wantsPlay).toBe(false);
    expect(within(stage()).getByRole('button', { name: /^Відтворити: Low Tide/ }).getAttribute('aria-current')).toBe('true');
  });

  it('search: typing opens the results and keeps the focus; clearing goes back; a section clears it', async () => {
    const { user, path } = await renderApp('/music');
    await waitForWorkspace({ stage: ['Музика'] });
    const field = screen.getByRole('searchbox', { name: 'Пошук треків' }) as HTMLInputElement;
    await user.type(field, 'glass');
    expect(path()).toBe('/music/search');
    await waitFor(() => expect(rows()).toEqual(['Northern Lights', 'Скляне місто']));
    expect(within(stage()).getByRole('status').textContent).toBe('Знайдено треків: 2');
    expect(document.activeElement).toBe(field);
    await user.clear(field);
    expect(path()).toBe('/music');
    await user.type(field, 'zzz');
    expect(await within(stage()).findByText('Нічого не знайдено.')).toBeTruthy();
    await user.click(sections().getByRole('link', { name: 'Медіатека' }));
    await waitFor(() => expect(field.value).toBe(''));
  });

  it('the queue: next to come can be reordered, removed and cleared; what plays stays', async () => {
    const { user } = await renderApp('/music/queue');
    await waitForWorkspace({ stage: ['Музика'] });
    const titles = () => within(within(stage()).getByRole('list', { name: 'Черга' })).getAllByRole('listitem').map((row) => row.querySelector('b')!.textContent);
    expect(titles()).toEqual(['Midnight Echo', 'Northern Lights', 'Тиша над Дніпром', 'Low Tide']);
    await user.click(within(stage()).getByRole('button', { name: 'Вище в черзі: Low Tide' }));
    await user.click(within(stage()).getByRole('button', { name: 'Прибрати з черги: Northern Lights' }));
    expect(titles()).toEqual(['Midnight Echo', 'Low Tide', 'Тиша над Дніпром']);
    await user.click(within(stage()).getByRole('button', { name: 'Очистити далі' }));
    expect(titles()).toEqual(['Midnight Echo']);
    expect((player().getByRole('button', { name: 'Наступний трек' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a track goes next or last in the queue, and into a new playlist that can be renamed and removed', async () => {
    const { music, user, path } = await renderApp('/music/library');
    await waitForWorkspace({ stage: ['Музика'] });
    await user.click(await within(stage()).findByRole('button', { name: 'Дії з треком: Paper Planets' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Слухати наступним' }));
    expect(music.store.getState().queue.items[1]!.track.title).toBe('Paper Planets');
    expect(screen.getByText('Трек звучатиме наступним')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();

    // A dialog that leads to another one: closing gives the focus back to what opened the first.
    const actions = within(stage()).getByRole('button', { name: 'Дії з треком: Paper Planets' });
    await user.click(actions);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Новий плейлист' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(actions));

    await user.click(actions);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Новий плейлист' }));
    await user.type(within(screen.getByRole('dialog', { name: 'Новий плейлист' })).getByRole('textbox', { name: 'Назва плейлиста' }), 'Дорога{Enter}');
    await waitFor(() => expect(path()).toMatch(/^\/music\/playlist-/));
    await waitFor(() => expect(rows()).toEqual(['Paper Planets']));
    expect(view().textContent).toBe('Дорога');

    await user.click(within(stage()).getByRole('button', { name: 'Перейменувати' }));
    const field = within(screen.getByRole('dialog', { name: 'Перейменувати' })).getByRole('textbox', { name: 'Назва плейлиста' });
    await user.clear(field);
    await user.type(field, 'Траса{Enter}');
    await waitFor(() => expect(view().textContent).toBe('Траса'));
    expect(sections().getByRole('link', { name: 'Траса' }).getAttribute('aria-current')).toBe('page');

    await user.click(within(stage()).getByRole('button', { name: 'Видалити плейлист' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Видалити плейлист' })).getByRole('button', { name: 'Видалити' }));
    await waitFor(() => expect(path()).toBe('/music/library'));
    expect(sections().queryByRole('link', { name: 'Траса' })).toBeNull();
  });

  it('a playlist is marked in the actions of a track and takes it in and out', async () => {
    const { app, user } = await renderApp('/music/library');
    await waitForWorkspace({ stage: ['Музика'] });
    await user.click(sections().getByRole('button', { name: 'Створити плейлист' }));
    await user.type(await screen.findByRole('textbox', { name: 'Назва плейлиста' }), 'Пізній вечір{Enter}');
    await sections().findByRole('link', { name: 'Пізній вечір' });
    await act(() => app.router.navigate('/music/library'));
    await user.click(await within(stage()).findByRole('button', { name: 'Дії з треком: Night Bus Home' }));
    const playlist = await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Пізній вечір' });
    const before = playlist.getAttribute('aria-pressed');
    await user.click(playlist);
    await waitFor(() => expect(playlist.getAttribute('aria-pressed')).not.toBe(before));
    await user.keyboard('{Escape}');
    await user.click(sections().getByRole('link', { name: 'Пізній вечір' }));
    await waitFor(() => expect(rows().includes('Night Bus Home')).toBe(before === 'false'));
  });

  it('the text of the track: the sung line is marked, a press on a line plays from it; Escape goes back', async () => {
    const { music, user, path } = await renderApp('/music/library');
    await waitForWorkspace({ stage: ['Музика'] });
    await user.click(player().getByRole('button', { name: 'Текст треку' }));
    expect(path()).toBe('/music/lyrics');
    const text = within(await within(stage()).findByRole('region', { name: 'Текст треку' }));
    const sung = () => text.getAllByRole('button').findIndex((line) => line.getAttribute('aria-current') === 'true');
    expect(sung()).toBeGreaterThan(0);
    await user.click(text.getAllByRole('button')[0]!);
    expect(sung()).toBe(0);
    expect(music.player.getState().wantsPlay).toBe(true);
    await user.keyboard('{Escape}');
    expect(path()).toBe('/music/library');
  });

  it('a track without a text says so; the button of an open panel closes it', async () => {
    const { user, path } = await renderApp('/music/lyrics');
    await waitForWorkspace({ stage: ['Музика'] });
    await user.click(player().getByRole('button', { name: 'Наступний трек' }));
    expect(await within(stage()).findByText('У цього треку немає тексту.')).toBeTruthy();
    await user.click(player().getByRole('button', { name: 'Текст треку' }));
    expect(path()).toBe('/music');
  });

  it('the sound: bands, presets and effects are kept on this device', async () => {
    const storage = createMemoryStorage();
    const first = await renderApp('/music/sound', { storage });
    await waitForWorkspace({ stage: ['Музика'] });
    const band = within(stage()).getByRole('slider', { name: '60 Гц' });
    fireEvent.keyDown(band, { key: 'PageUp' });
    expect(band.getAttribute('aria-valuetext')).toBe('+3 дБ');
    expect(within(stage()).getByText('Автопідсилення −3 дБ')).toBeTruthy();
    await first.user.click(within(stage()).getByRole('button', { name: 'Ехо' }));
    first.rendered.unmount();
    first.app.dispose();

    await renderApp('/music/sound', { storage });
    await waitForWorkspace({ stage: ['Музика'] });
    expect(within(stage()).getByRole('slider', { name: '60 Гц' }).getAttribute('aria-valuenow')).toBe('3');
    expect(within(stage()).getByRole('button', { name: 'Ехо' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('Space plays and pauses — unless a control has the focus', async () => {
    const { music, user } = await renderApp('/music');
    await waitForWorkspace({ stage: ['Музика'] });
    await user.keyboard(' ');
    expect(music.player.getState().wantsPlay).toBe(true);
    await user.click(screen.getByRole('searchbox', { name: 'Пошук треків' }));
    await user.keyboard(' ');
    expect(music.player.getState().wantsPlay).toBe(true);
  });

  it('a guest of a real library sees how to get one; nothing else is offered', async () => {
    await renderApp('/music/library', { signedOut: true });
    await waitForWorkspace({ stage: ['Музика'] });
    expect(within(stage()).getByText('Увійдіть в акаунт, щоб шукати й слухати музику.')).toBeTruthy();
    expect((screen.getByRole('searchbox', { name: 'Пошук треків' }) as HTMLInputElement).disabled).toBe(true);
    expect(sections().queryByRole('button', { name: 'Створити плейлист' })).toBeNull();
    expect(player().getByText('Нічого не грає')).toBeTruthy();
  });
});
