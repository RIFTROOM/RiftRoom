import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MUSIC_ROUTES, PLAYLIST_ROUTES, type TrackDto } from '@riftroom/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeRealtimeSocket } from '../platform/realtime/fake-realtime-socket';
import { waitForWorkspace } from '../test/workspace-ready';
import { createMemoryStorage } from '../platform/storage/key-value-storage';
import { AppRoot } from './AppRoot';
import { createLocalApiAdapters } from './composition/adapters.local-api';
import { createApp } from './composition/create-app';

/*
 * Real playback through the whole app (Stage 8.4–8.5): composition, Auth binding, HTTP adapter, engine, driver and
 * every Music view. Only the API (a fake `fetch`) and the sound itself (jsdom has none) are stand-ins; the real
 * audio is e2e-real/playback-real.spec.ts.
 */
const USER = { id: '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a', handle: 'olena', displayName: 'Олена Коваль' };
const ids = { drone: '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11', steps: '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e12' };
const track = (id: string, title: string): TrackDto => ({ id, title, artists: ['Synth'], album: null, durationMs: 90_000, attribution: null, genre: null, coverUrl: null, hasLyrics: false, liked: false });
const capabilities = { play: true, pause: true, seek: true, positionReadable: true, durationKnown: true, rateAdjustable: true, sync: 'precise', requiresUserAccount: false, backgroundPlayback: true };
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const stage = () => screen.getByRole('main', { name: 'Головна область' });
const dock = () => screen.getByRole('complementary', { name: 'Віджети' });
const player = () => within(screen.getByRole('region', { name: 'Плеєр' }));
const audio = () => document.querySelector('audio')!;
const fire = (type: string) => act(() => void audio().dispatchEvent(new Event(type)));

async function setup(path = '/music/library') {
  const server = { signedIn: true, gone: new Set<string>() };
  const fetch = vi.fn(async (input: string, _init: RequestInit) => {
    const url = new URL(input, 'http://x');
    if (url.pathname === '/api/auth/session') return json(200, server.signedIn ? { status: 'authenticated', user: USER } : { status: 'anonymous' });
    if (!server.signedIn) return json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } });
    if (url.pathname === MUSIC_ROUTES.tracks) return json(200, { tracks: [track(ids.drone, 'Дрон'), track(ids.steps, 'Кроки')], nextCursor: null });
    if (url.pathname === MUSIC_ROUTES.liked || url.pathname === MUSIC_ROUTES.recent) return json(200, { tracks: [], nextCursor: null });
    if (url.pathname === PLAYLIST_ROUTES.list) return json(200, { playlists: [] });
    const id = Object.values(ids).find((one) => url.pathname === MUSIC_ROUTES.playback(one));
    if (id && server.gone.has(id)) return json(404, { error: { code: 'NOT_FOUND', message: 'x' } });
    if (id) return json(200, { trackId: id, provider: 'local-audio', media: { kind: 'stream', url: MUSIC_ROUTES.audio(id), mimeType: 'audio/wav' }, capabilities });
    return json(204);
  });
  const app = createApp({ apiBaseUrl: '' }, { adapters: createLocalApiAdapters({ fetch, realtimeSocket: createFakeRealtimeSocket }), history: { kind: 'memory', initialEntries: [path] }, overrides: { storage: createMemoryStorage() } });
  const view = render(<AppRoot app={app} />);
  await waitForWorkspace(path.startsWith('/music') ? { stage: ['Музика'] } : { dock: ['Музика'] });
  return { app, server, user: userEvent.setup(), view };
}
const start = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
  await user.click(within(await screen.findByRole('list', { name: 'Треки' })).getByRole('button', { name: new RegExp(`^Відтворити: ${title}`) }));
  await waitFor(() => expect(audio()?.getAttribute('src')).toBeTruthy());
  fire('loadedmetadata');
};

describe('real playback in the app', () => {
  const play = vi.fn<() => Promise<void>>();
  let paused = true;

  beforeEach(() => {
    paused = true;
    play.mockReset().mockImplementation(async () => void (paused = false));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => void (paused = true));
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
    vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(90);
  });
  afterEach(() => void vi.restoreAllMocks());

  it('opening the app makes no sound and no audio element; a press on a track plays it once', async () => {
    const { app, user } = await setup();
    await screen.findByRole('list', { name: 'Треки' });
    expect(audio()).toBeNull();
    expect((player().getByRole('button', { name: 'Відтворити' }) as HTMLButtonElement).disabled).toBe(true);
    await start(user, 'Дрон');
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    fire('playing');
    expect(player().getByText('Дрон')).toBeTruthy();
    expect(player().getByRole('button', { name: 'Пауза' })).toBeTruthy();
    app.dispose();
    expect(audio()).toBeNull();
  });

  it('the library marks the track of the player — playing or paused — and only that one', async () => {
    const { app, user } = await setup();
    const list = await screen.findByRole('list', { name: 'Треки' });
    const marked = () => [...list.querySelectorAll('[aria-current="true"]')].map((row) => row.textContent);
    expect(marked()).toEqual([]);
    await start(user, 'Дрон');
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    fire('playing');
    expect(marked()).toEqual(['Пауза: Дрон Synth']);
    await user.click(player().getByRole('button', { name: 'Пауза' }));
    fire('pause');
    expect(marked()).toEqual(['Відтворити: Дрон Synth']);
    await start(user, 'Кроки');
    expect(marked()).toEqual([expect.stringContaining('Кроки')]);
    app.dispose();
  });

  it('moving Music and opening other sections keeps the element, its source and the one play()', async () => {
    const { app, user } = await setup();
    await start(user, 'Дрон');
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    fire('playing');
    const element = audio();
    for (const path of ['/', '/chat', '/music', '/music/now', '/music/sound', '/', '/music/lyrics']) {
      await act(() => app.router.navigate(path));
      expect(audio()).toBe(element);
    }
    await act(() => app.router.navigate('/'));
    expect(await within(dock()).findByText('Дрон')).toBeTruthy();
    expect(within(dock()).getByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(document.querySelectorAll('audio')).toHaveLength(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(paused).toBe(false);
    app.dispose();
  });

  it('the browser refuses to start sound: it says what to do, and the next press plays', async () => {
    const { app, user } = await setup();
    play.mockRejectedValueOnce(new DOMException('no gesture', 'NotAllowedError'));
    await start(user, 'Дрон');
    expect((await player().findByRole('alert')).textContent).toContain('Браузер не дозволив');
    expect(play).toHaveBeenCalledTimes(1); // it did not try again by itself
    await user.click(player().getByRole('button', { name: 'Відтворити' }));
    fire('playing');
    expect(play).toHaveBeenCalledTimes(2);
    expect(player().queryByRole('alert')).toBeNull();
    app.dispose();
  });

  it('a withdrawn track says so and the next one plays', async () => {
    const { app, server, user } = await setup();
    server.gone.add(ids.drone);
    const list = await screen.findByRole('list', { name: 'Треки' });
    await user.click(within(list).getByRole('button', { name: /^Відтворити: Дрон/ }));
    expect((await player().findByRole('alert')).textContent).toContain('більше недоступний');
    expect(play).not.toHaveBeenCalled();
    await start(user, 'Кроки');
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    expect(player().queryByRole('alert')).toBeNull();
    app.dispose();
  });

  it('the session ended on the server: the next track finds out, and the tab becomes a guest', async () => {
    const { app, server, user } = await setup();
    const list = await screen.findByRole('list', { name: 'Треки' });
    server.signedIn = false;
    await user.click(within(list).getByRole('button', { name: /^Відтворити: Дрон/ }));
    expect(await within(stage()).findByText(/Увійдіть в акаунт/)).toBeTruthy();
    expect(play).not.toHaveBeenCalled();
    app.dispose();
  });

  it('signing out stops the sound and empties the library; a guest sees how to get one', async () => {
    const { app, server, user } = await setup();
    await start(user, 'Дрон');
    fire('playing');
    server.signedIn = false;
    await act(() => app.dependencies.auth.useCases.refreshSession());
    expect(paused).toBe(true);
    expect(audio().hasAttribute('src')).toBe(false);
    expect(await within(stage()).findByText(/Увійдіть в акаунт/)).toBeTruthy();
    expect(screen.queryByText('Дрон')).toBeNull();
    app.dispose();
  });
});
