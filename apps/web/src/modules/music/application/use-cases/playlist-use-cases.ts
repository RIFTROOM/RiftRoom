import { PlaylistLimitReachedError, type PlaylistSummary } from '../ports/playlist-library.port';
import type { TrackId } from '../../domain/track';
import type { OpenPlaylist } from '../state/music-store';
import type { MusicContext, MusicUseCaseDeps } from './context';

/** The account's own playlists. The server decides; after every change the lists are read again. */
export function createPlaylistUseCases({ playlists, store }: MusicUseCaseDeps, context: MusicContext) {
  let listing = new AbortController();
  let opening = new AbortController();

  async function loadList(): Promise<void> {
    if (!context.active()) return;
    listing.abort();
    const mine = new AbortController();
    listing = mine;
    store.setState(({ playlists: now }) => ({ playlists: { ...now, status: now.status === 'ready' ? 'ready' : 'loading' } }));
    try {
      const items = await playlists.list(null, { signal: mine.signal });
      if (!mine.signal.aborted) store.setState({ playlists: { status: 'ready', items } });
    } catch (error) {
      if (mine.signal.aborted) return;
      store.setState(({ playlists: now }) => ({ playlists: { ...now, status: 'error' } }));
      context.failed(error);
    }
  }

  const setOpen = (values: Partial<OpenPlaylist>) => store.setState(({ openPlaylist }) => (openPlaylist ? { openPlaylist: { ...openPlaylist, ...values } } : {}));

  async function loadOpen(id: string): Promise<void> {
    opening.abort();
    const mine = new AbortController();
    opening = mine;
    try {
      const details = await playlists.open(id, { signal: mine.signal });
      if (mine.signal.aborted) return;
      setOpen(details ? { title: details.title, status: 'ready', tracks: context.learn(details.tracks) } : { status: 'missing', tracks: [] });
    } catch (error) {
      if (mine.signal.aborted) return;
      setOpen({ status: 'error' });
      context.failed(error);
    }
  }

  /** Runs one change and reads back what the server has; false — it did not happen, and the listener was told. */
  async function change(work: () => Promise<unknown>, playlistId: string | null): Promise<boolean> {
    if (!context.active()) return false;
    const stillMine = context.owner();
    let done = true;
    try {
      await work();
    } catch (error) {
      if (!stillMine()) return false;
      done = false;
      context.note(error instanceof PlaylistLimitReachedError ? 'playlist-limit' : 'playlist-failed');
      context.failed(error);
    }
    if (!stillMine()) return false;
    void loadList();
    if (playlistId !== null && store.getState().openPlaylist?.id === playlistId) void loadOpen(playlistId);
    return done;
  }

  return {
    reset(): void {
      listing.abort();
      opening.abort();
      void loadList();
    },
    dispose(): void {
      listing.abort();
      opening.abort();
    },

    useCases: {
      reloadPlaylists: () => void loadList(),
      /** Shows a playlist; null — none is on the screen. */
      openPlaylist(id: string | null): void {
        const open = store.getState().openPlaylist;
        if (id === null || !context.active()) {
          opening.abort();
          if (open) store.setState({ openPlaylist: null });
          return;
        }
        // What is already here stays while it is read again.
        const title = store.getState().playlists.items.find((item) => item.id === id)?.title ?? '';
        if (open?.id !== id || open.status === 'error') store.setState({ openPlaylist: { id, title, status: 'loading', tracks: [] } });
        void loadOpen(id);
      },
      /** The playlists with their mark for one track, for the menu of the track; null — could not be read. */
      async playlistsOf(trackId: TrackId, signal: AbortSignal): Promise<readonly PlaylistSummary[] | null> {
        if (!context.active()) return [];
        try {
          return await playlists.list(trackId, { signal });
        } catch (error) {
          if (!signal.aborted) context.failed(error);
          return null;
        }
      },
      /** The id of the new playlist; null — it was not created. `withTrack` goes straight into it. */
      async createPlaylist(title: string, withTrack: TrackId | null = null): Promise<string | null> {
        let id: string | null = null;
        const done = await change(async () => {
          id = (await playlists.create(title)).id;
          if (withTrack !== null) await playlists.setTrack(id, withTrack, true);
        }, null);
        if (done) context.note('playlist-created');
        return id;
      },
      renamePlaylist: (id: string, title: string) => change(() => playlists.rename(id, title), id),
      async removePlaylist(id: string): Promise<boolean> {
        const done = await change(() => playlists.remove(id), null);
        if (done) context.note('playlist-removed');
        return done;
      },
      async setInPlaylist(id: string, trackId: TrackId, included: boolean): Promise<boolean> {
        const done = await change(() => playlists.setTrack(id, trackId, included), id);
        if (done) context.note(included ? 'playlist-track-added' : 'playlist-track-removed');
        return done;
      },
      /** One place up or down; the screen does not wait for the server. */
      moveInPlaylist(trackId: TrackId, step: 1 | -1): void {
        const open = store.getState().openPlaylist;
        const from = open?.tracks.findIndex(({ id }) => id === trackId) ?? -1;
        const to = from + step;
        if (!open || from === -1 || to < 0 || to >= open.tracks.length) return;
        const tracks = open.tracks.toSpliced(from, 1).toSpliced(to, 0, open.tracks[from]!);
        setOpen({ tracks });
        void change(() => playlists.moveTrack(open.id, trackId, tracks[to + 1]?.id ?? null), open.id);
      },
    },
  };
}
