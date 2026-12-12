import type { PlaybackControlPort } from '../../../playback';
import { createQueue, currentItem, EMPTY_QUEUE } from '../../domain/queue';
import type { Track, TrackId } from '../../domain/track';
import { MusicSignedOutError, type LibraryPage, type MusicLibraryPort } from '../ports/music-library.port';
import { EMPTY_LIBRARY, type LibraryState, type MusicStore } from '../state/music-store';

export interface PlayerUseCaseDeps {
  readonly library: MusicLibraryPort;
  readonly controls: PlaybackControlPort;
  readonly store: MusicStore;
  readonly onSignedOut?: (() => void) | undefined;
}

/** Typing is not searching: the request goes out when the typing stops for this long. */
export const SEARCH_DELAY_MS = 250;

type ListName = 'results' | 'liked';

/**
 * The real library and player (Stage 8.4). Everything belongs to ONE account: `setAccount` with another one, or none,
 * stops the sound and forgets the lists — a late answer for the previous account is dropped.
 *
 * Nothing here starts sound except `playTrack`, `playEntry`, `next` and `previous`, and each is a user's press.
 */
export function createPlayerUseCases({ library, controls, store, onSignedOut }: PlayerUseCaseDeps) {
  let account: string | null = null;
  let disposed = false;
  /** Every track seen in a list: the queue holds ids, the interface needs titles. */
  const known = new Map<string, Track>();
  const requests: Record<ListName, AbortController> = { results: new AbortController(), liked: new AbortController() };
  const cursors: Record<ListName, string | null> = { results: null, liked: null };
  /** What each list asked for last: a retry after a failure asks for exactly that again. */
  const lastAsked: Record<ListName, 'start' | 'next'> = { results: 'start', liked: 'start' };
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  /** Per track: what the user last asked for, and what the server is known to have. */
  const likes = new Map<TrackId, { wanted: boolean; saved: boolean; saving: boolean }>();

  const patch = (change: Partial<LibraryState>) => store.setState(({ library: current }) => ({ library: { ...(current ?? EMPTY_LIBRARY), ...change } }));
  const read = () => store.getState().library ?? EMPTY_LIBRARY;

  const setHeart = (id: TrackId, liked: boolean) =>
    store.setState(({ liked: hearts }) => {
      const { [id]: was, ...rest } = hearts;
      if ((was === true) === liked) return {};
      return { liked: liked ? { ...hearts, [id]: true } : rest };
    });

  let shownQueue = controls.getState().queue;
  let shownError = controls.getState().error;
  const offControls = controls.subscribe(() => {
    const { queue, error } = controls.getState();
    if (error !== shownError) {
      shownError = error;
      if (error === 'signed-out') onSignedOut?.();
    }
    if (queue === shownQueue) return;
    shownQueue = queue;
    const items = queue.items.flatMap(({ id, trackId }) => {
      const track = known.get(trackId);
      return track ? [{ id, track }] : [];
    });
    const next = createQueue({ items, currentIndex: queue.currentIndex });
    store.setState({ queue: next.ok ? next.value : EMPTY_QUEUE });
  });

  function failed(error: unknown): void {
    if (error instanceof MusicSignedOutError) onSignedOut?.();
  }

  async function loadPage(name: ListName, from: 'start' | 'next'): Promise<void> {
    const cursor = from === 'start' ? null : cursors[name];
    if (account === null || disposed || (from === 'next' && cursor === null)) return;
    requests[name].abort();
    const mine = new AbortController();
    requests[name] = mine;
    lastAsked[name] = from;
    const before = from === 'start' ? [] : read()[name].tracks;
    // The old list stays on the screen until the new one is here: no flicker while typing.
    patch({ [name]: { ...read()[name], status: 'loading' } });
    try {
      const options = { signal: mine.signal };
      const page: LibraryPage = await (name === 'results' ? library.search(read().query.trim(), cursor, options) : library.liked(cursor, options));
      if (mine.signal.aborted) return;
      for (const { track, liked } of page.tracks) {
        known.set(track.id, track);
        const like = likes.get(track.id);
        // A change that is still being saved is newer than this answer.
        if (like?.saving) continue;
        likes.set(track.id, { wanted: liked, saved: liked, saving: false });
        setHeart(track.id, liked);
      }
      cursors[name] = page.nextCursor;
      const seen = new Set(before.map(({ id }) => id));
      const tracks = [...before, ...page.tracks.map(({ track }) => track).filter(({ id }) => !seen.has(id))];
      patch({ [name]: { status: 'ready', tracks, hasMore: page.nextCursor !== null } });
    } catch (error) {
      if (mine.signal.aborted) return;
      patch({ [name]: { ...read()[name], status: 'error' } });
      failed(error);
    }
  }

  /** Saves the last wish; presses made meanwhile end in one more request, never in two at once. */
  async function saveLike(id: TrackId): Promise<void> {
    const like = likes.get(id);
    if (!like || like.saving) return;
    const owner = account;
    like.saving = true;
    try {
      while (like.wanted !== like.saved) {
        const { wanted } = like;
        await library.setLiked(id, wanted);
        if (disposed || account !== owner) return;
        like.saved = wanted;
      }
    } catch (error) {
      if (disposed || account !== owner) return;
      like.wanted = like.saved;
      showLike(id, like.saved);
      patch({ likeFailed: true });
      failed(error);
    } finally {
      like.saving = false;
    }
  }

  /** The heart and the "liked" shelf at once, before the server has answered. */
  function showLike(id: TrackId, liked: boolean): void {
    setHeart(id, liked);
    const { liked: shelf } = read();
    const track = known.get(id);
    const rest = shelf.tracks.filter((other) => other.id !== id);
    patch({ liked: { ...shelf, tracks: liked && track ? [track, ...rest] : rest } });
  }

  function toggleLike(id: TrackId): void {
    const like = likes.get(id);
    if (disposed || account === null || !like) return;
    like.wanted = !like.wanted;
    patch({ likeFailed: false });
    showLike(id, like.wanted);
    void saveLike(id);
  }

  const whenKnown = (id: TrackId, action: (id: string) => void) => {
    if (!disposed && account !== null && known.has(id)) action(id);
  };

  return {
    /** Called on every change of the session; the same account again changes nothing. */
    setAccount(next: string | null): void {
      if (disposed || next === account) return;
      account = next;
      clearTimeout(searchTimer);
      for (const name of ['results', 'liked'] as const) {
        requests[name].abort();
        cursors[name] = null;
      }
      controls.stop();
      known.clear();
      likes.clear();
      store.setState({ liked: {}, library: { ...EMPTY_LIBRARY, signedIn: next !== null } });
      if (next === null) return;
      void loadPage('results', 'start');
      void loadPage('liked', 'start');
    },

    setQuery(query: string): void {
      if (disposed || account === null || query === read().query) return;
      patch({ query });
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => void loadPage('results', 'start'), SEARCH_DELAY_MS);
    },
    /** The next page — or, after a failure, the same request once more. */
    loadMore: (name: ListName) => void loadPage(name, read()[name].status === 'error' ? lastAsked[name] : 'next'),
    reload: (name: ListName) => void loadPage(name, 'start'),

    toggleLike,
    toggleCurrentLike(): void {
      const item = currentItem(store.getState().queue);
      if (item) toggleLike(item.track.id);
    },

    playTrack: (id: TrackId) => whenKnown(id, controls.playNow),
    enqueue: (id: TrackId) => whenKnown(id, controls.enqueue),
    playEntry: (entryId: string) => controls.jumpTo(entryId),
    removeEntry: (entryId: string) => controls.removeFromQueue(entryId),
    moveEntry: (entryId: string, step: 1 | -1) => controls.moveInQueue(entryId, step),
    clearUpcoming: () => controls.clearUpcoming(),
    next: () => controls.next(),
    previous: () => controls.previous(),
    /** 0…100 of the track. */
    seekTo(progress: number): void {
      const { durationMs } = controls.getState();
      if (durationMs !== null) controls.seek((durationMs * progress) / 100);
    },
    setVolume: (volume: number) => controls.setVolume(volume),
    readControls: () => controls.getState(),
    subscribe: (listener: () => void) => controls.subscribe(listener),

    dispose(): void {
      if (disposed) return;
      disposed = true;
      clearTimeout(searchTimer);
      for (const request of Object.values(requests)) request.abort();
      offControls();
    },
  };
}

export type PlayerUseCases = ReturnType<typeof createPlayerUseCases>;
