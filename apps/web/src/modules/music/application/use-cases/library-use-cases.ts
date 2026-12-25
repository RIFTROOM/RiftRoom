import type { LibraryPage } from '../ports/music-library.port';
import { EMPTY_LIST, SHELVES, type MusicState, type ShelfName } from '../state/music-store';
import type { TrackId } from '../../domain/track';
import type { MusicContext, MusicUseCaseDeps } from './context';

/** Typing is not searching: the request goes out when the typing stops for this long. */
export const SEARCH_DELAY_MS = 250;

/** The shelves of the library, the search and "liked". */
export function createLibraryUseCases({ library, store }: MusicUseCaseDeps, context: MusicContext) {
  const requests = new Map<ShelfName, AbortController>();
  const cursors = new Map<ShelfName, string | null>();
  /** What each shelf asked for last: a retry after a failure asks for exactly that again. */
  const lastAsked = new Map<ShelfName, 'start' | 'next'>();
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  /** Per track: what the user last asked for, and what the server is known to have. */
  const likes = new Map<TrackId, { wanted: boolean; saved: boolean; saving: boolean }>();

  const shelf = (name: ShelfName) => store.getState().shelves[name];
  const setShelf = (name: ShelfName, change: Partial<MusicState['shelves'][ShelfName]>) =>
    store.setState(({ shelves }) => ({ shelves: { ...shelves, [name]: { ...shelves[name], ...change } } }));

  const setHeart = (id: TrackId, liked: boolean) =>
    store.setState(({ liked: hearts }) => {
      const { [id]: was, ...rest } = hearts;
      if ((was === true) === liked) return {};
      return { liked: liked ? { ...hearts, [id]: true } : rest };
    });

  context.onLearned((tracks) => {
    for (const { track, liked } of tracks) {
      // A change that is still being saved is newer than this answer.
      if (likes.get(track.id)?.saving) continue;
      likes.set(track.id, { wanted: liked, saved: liked, saving: false });
      setHeart(track.id, liked);
    }
  });

  function ask(name: ShelfName, cursor: string | null, signal: AbortSignal): Promise<LibraryPage> {
    switch (name) {
      case 'catalogue':
        return library.search('', cursor, { signal });
      case 'results':
        return library.search(store.getState().query.trim(), cursor, { signal });
      default:
        return library[name](cursor, { signal });
    }
  }

  async function loadPage(name: ShelfName, from: 'start' | 'next'): Promise<void> {
    const cursor = from === 'start' ? null : (cursors.get(name) ?? null);
    if (!context.active() || (from === 'next' && cursor === null)) return;
    requests.get(name)?.abort();
    const mine = new AbortController();
    requests.set(name, mine);
    lastAsked.set(name, from);
    const before = from === 'start' ? [] : shelf(name).tracks;
    // The old list stays on the screen until the new one is here: no flicker while typing.
    setShelf(name, { status: 'loading' });
    try {
      const page = await ask(name, cursor, mine.signal);
      if (mine.signal.aborted) return;
      cursors.set(name, page.nextCursor);
      const seen = new Set(before.map(({ id }) => id));
      setShelf(name, { status: 'ready', tracks: [...before, ...context.learn(page.tracks).filter(({ id }) => !seen.has(id))], hasMore: page.nextCursor !== null });
    } catch (error) {
      if (mine.signal.aborted) return;
      setShelf(name, { status: 'error' });
      context.failed(error);
    }
  }

  /** Saves the last wish; presses made meanwhile end in one more request, never in two at once. */
  async function saveLike(id: TrackId): Promise<void> {
    const like = likes.get(id);
    if (!like || like.saving) return;
    const stillMine = context.owner();
    like.saving = true;
    try {
      while (like.wanted !== like.saved) {
        const { wanted } = like;
        await library.setLiked(id, wanted);
        if (!stillMine()) return;
        like.saved = wanted;
      }
    } catch (error) {
      if (!stillMine()) return;
      like.wanted = like.saved;
      showLike(id, like.saved);
      context.note('like-failed');
      context.failed(error);
    } finally {
      like.saving = false;
    }
  }

  /** The heart and the "liked" shelf at once, before the server has answered. */
  function showLike(id: TrackId, liked: boolean): void {
    setHeart(id, liked);
    const track = context.known.get(id);
    const rest = shelf('liked').tracks.filter((other) => other.id !== id);
    setShelf('liked', { tracks: liked && track ? [track, ...rest] : rest });
  }

  return {
    /** After the account has changed: nothing of the previous one is left. */
    reset(): void {
      clearTimeout(searchTimer);
      for (const request of requests.values()) request.abort();
      for (const state of [requests, cursors, lastAsked, likes]) state.clear();
      if (!context.active()) return;
      for (const name of SHELVES) if (name !== 'results') void loadPage(name, 'start');
    },
    /** A track has started: it is the first of "recently played" at once, and on the server. */
    played(id: TrackId): void {
      const track = context.known.get(id);
      if (track) setShelf('recent', { tracks: [track, ...shelf('recent').tracks.filter((other) => other.id !== id)] });
      // Missing one play is not worth a word to the listener.
      void library.recordPlayed(id).catch(context.failed);
    },
    dispose(): void {
      clearTimeout(searchTimer);
      for (const request of requests.values()) request.abort();
    },

    useCases: {
      setQuery(query: string): void {
        if (!context.active() || query === store.getState().query) return;
        store.setState({ query });
        clearTimeout(searchTimer);
        if (query.trim() !== '') {
          searchTimer = setTimeout(() => void loadPage('results', 'start'), SEARCH_DELAY_MS);
          // Already "searching" while the typing goes on: an old answer is not the answer to this.
          setShelf('results', { status: 'loading' });
          return;
        }
        requests.get('results')?.abort();
        store.setState(({ shelves }) => ({ shelves: { ...shelves, results: EMPTY_LIST } }));
      },
      /** The next page — or, after a failure, the same request once more. */
      loadMore: (name: ShelfName) => void loadPage(name, shelf(name).status === 'error' ? (lastAsked.get(name) ?? 'start') : 'next'),
      toggleLike(id: TrackId): void {
        const like = likes.get(id);
        if (!context.active() || !like) return;
        like.wanted = !like.wanted;
        showLike(id, like.wanted);
        void saveLike(id);
      },
    },
  };
}
