import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaylistLimitReachedError } from '../application/ports/playlist-library.port';
import { id, settle, setup, summary } from './setup';

async function signedIn() {
  const context = setup();
  context.use.setAccount('ann');
  await settle();
  return context;
}

describe('playlist use cases', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('opens a playlist: its title at once, its tracks when they come; a missing one says so', async () => {
    const { use, state, playlists } = await signedIn();
    use.openPlaylist('p1');
    expect(state().openPlaylist).toMatchObject({ title: 'Список p1', status: 'loading' });
    await settle();
    expect(state().openPlaylist).toMatchObject({ title: 'Вечір', status: 'ready', tracks: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] });
    playlists.open.mockResolvedValueOnce(null);
    use.openPlaylist('gone');
    await settle();
    expect(state().openPlaylist?.status).toBe('missing');
    use.openPlaylist(null);
    expect(state().openPlaylist).toBeNull();
  });

  it('creates one with a track in it and reads the list again', async () => {
    const { use, state, playlists } = await signedIn();
    playlists.list.mockResolvedValueOnce([summary('p2'), summary('p1')]);
    await expect(use.createPlaylist('Ранок', id('a'))).resolves.toBe('p2');
    expect(playlists.setTrack).toHaveBeenCalledWith('p2', 'a', true);
    await settle();
    expect(state().playlists.items).toHaveLength(2);
    expect(state().note?.kind).toBe('playlist-created');
  });

  it('a limit and a failure are different words; the list is read back', async () => {
    const { use, state, playlists } = await signedIn();
    playlists.create.mockRejectedValueOnce(new PlaylistLimitReachedError());
    await expect(use.createPlaylist('Ще один')).resolves.toBeNull();
    expect(state().note?.kind).toBe('playlist-limit');
    playlists.setTrack.mockRejectedValueOnce(new Error('offline'));
    await expect(use.setInPlaylist('p1', id('a'), true)).resolves.toBe(false);
    expect(state().note?.kind).toBe('playlist-failed');
    expect(playlists.list).toHaveBeenCalledTimes(3);
  });

  it('adding and taking away shows in the open playlist', async () => {
    const { use, state, playlists } = await signedIn();
    use.openPlaylist('p1');
    await settle();
    await use.setInPlaylist('p1', id('a'), false);
    expect(state().note?.kind).toBe('playlist-track-removed');
    expect(playlists.open).toHaveBeenCalledTimes(2);
    await use.setInPlaylist('other', id('a'), true);
    expect(playlists.open).toHaveBeenCalledTimes(2);
  });

  it('moves a track at once and tells the server what it now stands before', async () => {
    const { use, state, playlists } = await signedIn();
    use.openPlaylist('p1');
    await settle();
    const order = () => state().openPlaylist!.tracks.map((track) => track.id).join('');
    use.moveInPlaylist(id('a'), 1);
    expect(order()).toBe('bac');
    expect(playlists.moveTrack).toHaveBeenLastCalledWith('p1', 'a', 'c');
    use.moveInPlaylist(id('c'), 1);
    expect(playlists.moveTrack).toHaveBeenCalledTimes(1);
    use.moveInPlaylist(id('a'), 1);
    expect(playlists.moveTrack).toHaveBeenLastCalledWith('p1', 'a', null);
  });

  it('marks the playlists that hold a track; null — could not be read', async () => {
    const { use, playlists } = await signedIn();
    playlists.list.mockResolvedValueOnce([summary('p1', { contains: true })]);
    await expect(use.playlistsOf(id('a'), new AbortController().signal)).resolves.toMatchObject([{ contains: true }]);
    playlists.list.mockRejectedValueOnce(new Error('offline'));
    await expect(use.playlistsOf(id('a'), new AbortController().signal)).resolves.toBeNull();
  });

  it('the previous account gets no note about its unfinished change', async () => {
    const { use, state, playlists } = await signedIn();
    let fail!: (error: Error) => void;
    playlists.rename.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
    );
    const change = use.renamePlaylist('p1', 'Нова назва');
    use.setAccount('bob');
    fail(new Error('offline'));
    await expect(change).resolves.toBe(false);
    expect(state().note).toBeNull();
  });
});
