import { currentItem } from '../../domain/queue';
import type { MusicApiPort } from '../ports/music-api.port';
import type { PlaybackSessionPort, PlaybackState } from '../ports/playback-session.port';
import type { MusicStore } from '../state/music-store';

export interface MusicUseCaseDeps {
  readonly api: MusicApiPort;
  readonly playback: PlaybackSessionPort;
  readonly store: MusicStore;
}

/**
 * Music use cases. They talk to the ports and the store only — no React, no router, no Workspace,
 * no Dock / Stage placement. After `dispose()` late results are dropped, commands are ignored and
 * every subscription handed out through `subscribeToPlayback` is released.
 */
export function createMusicUseCases({ api, playback, store }: MusicUseCaseDeps) {
  let disposed = false;
  let loading: Promise<void> | undefined;
  const subscriptions = new Set<() => void>();

  /** Loads the queue: once; concurrent calls share the request; again only after an error. */
  function loadMusic(): Promise<void> {
    if (disposed || store.getState().queueStatus === 'ready') return Promise.resolve();
    loading ??= (async () => {
      store.setState({ queueStatus: 'loading' });
      try {
        const queue = await api.getQueue();
        if (!disposed) store.setState({ queue, queueStatus: 'ready' });
      } catch {
        if (!disposed) store.setState({ queueStatus: 'error' });
      } finally {
        loading = undefined;
      }
    })();
    return loading;
  }

  function readPlayback(): PlaybackState {
    return playback.getState();
  }

  function subscribeToPlayback(listener: () => void): () => void {
    if (disposed) return () => {};
    const unsubscribe = playback.subscribe(listener);
    const release = () => {
      if (subscriptions.delete(release)) unsubscribe();
    };
    subscriptions.add(release);
    return release;
  }

  function togglePlayback(): void {
    if (!disposed) playback.togglePlayback();
  }

  /** Likes / unlikes the current track (nothing to like on an empty queue). */
  function toggleLike(): void {
    if (disposed) return;
    const item = currentItem(store.getState().queue);
    if (!item) return;
    store.setState(({ liked }) => {
      const { [item.track.id]: wasLiked, ...rest } = liked;
      return { liked: wasLiked ? rest : { ...liked, [item.track.id]: true } };
    });
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const release of subscriptions) release(); // deleting the visited entry is safe in a Set
  }

  return { loadMusic, readPlayback, subscribeToPlayback, togglePlayback, toggleLike, dispose };
}

export type MusicUseCases = ReturnType<typeof createMusicUseCases>;
