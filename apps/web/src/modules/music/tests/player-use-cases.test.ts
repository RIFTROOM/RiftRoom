import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMusicPlayerModule } from '../music.module';
import { MusicSignedOutError, type LibraryPage, type MusicLibraryPort } from '../application/ports/music-library.port';
import { SEARCH_DELAY_MS } from '../application/use-cases/player-use-cases';
import { createTrack, type Track, type TrackId } from '../domain/track';
import { createFakeControls } from './fake-controls';

const track = (id: string): Track => {
  const result = createTrack({ id, title: `Трек ${id}`, artists: ['Synth'], durationMs: 30_000 });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};
const page = (ids: string, { liked = '', nextCursor = null as string | null } = {}): LibraryPage => ({
  tracks: [...ids].map((id) => ({ track: track(id), liked: liked.includes(id) })),
  nextCursor,
});
const id = (raw: string) => raw as TrackId;

function setup() {
  const library = {
    search: vi.fn<MusicLibraryPort['search']>(async () => page('abc', { liked: 'b' })),
    liked: vi.fn<MusicLibraryPort['liked']>(async () => page('b', { liked: 'b' })),
    setLiked: vi.fn<MusicLibraryPort['setLiked']>(async () => undefined),
  };
  const onSignedOut = vi.fn();
  const controls = createFakeControls();
  const music = createMusicPlayerModule({ library, controls, onSignedOut });
  const player = music.player!;
  const shown = (name: 'results' | 'liked') => music.store.getState().library![name].tracks.map((item) => item.id).join('');
  return { library, onSignedOut, controls, music, player, shown, state: music.store.getState };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

describe('player use cases', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('a guest has no library and asks the API for nothing', async () => {
    const { library, player, state } = setup();
    player.setAccount(null);
    player.setQuery('дрон');
    player.playTrack(id('a'));
    player.loadMore('results');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(library.search).not.toHaveBeenCalled();
    expect(state().library).toMatchObject({ signedIn: false, query: '' });
    expect(state().queue.items).toEqual([]);
  });

  it('signing in loads the catalogue and "liked" once; nothing plays', async () => {
    const { library, player, shown, state, controls } = setup();
    player.setAccount('ann');
    player.setAccount('ann');
    await settle();
    expect(shown('results')).toBe('abc');
    expect(shown('liked')).toBe('b');
    expect(state().liked).toEqual({ b: true });
    expect(library.search).toHaveBeenCalledTimes(1);
    expect(controls.getState()).toMatchObject({ phase: 'idle', wantsPlay: false });
  });

  it('searches when the typing stops, trims the query, and drops the answer of an older search', async () => {
    const { library, player, shown } = setup();
    player.setAccount('ann');
    await settle();
    const answers: ((value: LibraryPage) => void)[] = [];
    library.search.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    for (const text of ['д', 'др', 'дрон ']) player.setQuery(text);
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    expect(library.search).toHaveBeenCalledTimes(2);
    expect(library.search.mock.lastCall!.slice(0, 2)).toEqual(['дрон', null]);
    player.setQuery('кроки');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    expect(library.search.mock.calls[1]![2]!.signal!.aborted).toBe(true);
    answers[1]!(page('c'));
    answers[0]!(page('a'));
    await settle();
    expect(shown('results')).toBe('c');
  });

  it('pages without repeating a track; a failed page keeps the list and can be asked again', async () => {
    const { library, player, shown, state } = setup();
    library.search.mockResolvedValueOnce(page('ab', { nextCursor: 'after-b' }));
    player.setAccount('ann');
    await settle();
    expect(state().library!.results.hasMore).toBe(true);
    library.search.mockRejectedValueOnce(new Error('offline'));
    player.loadMore('results');
    await settle();
    expect(state().library!.results.status).toBe('error');
    expect(shown('results')).toBe('ab');
    library.search.mockResolvedValueOnce(page('bc'));
    player.loadMore('results');
    await settle();
    expect(library.search.mock.lastCall!.slice(0, 2)).toEqual(['', 'after-b']);
    expect(shown('results')).toBe('abc');
    expect(state().library!.results).toMatchObject({ status: 'ready', hasMore: false });
  });

  it('a failed new search is retried as a new search, not as the next page of the old one', async () => {
    const { library, player, shown } = setup();
    library.search.mockResolvedValueOnce(page('ab', { nextCursor: 'after-b' }));
    player.setAccount('ann');
    await settle();
    library.search.mockRejectedValueOnce(new Error('offline'));
    player.setQuery('дрон');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    library.search.mockResolvedValueOnce(page('c'));
    player.loadMore('results');
    await settle();
    expect(library.search.mock.lastCall!.slice(0, 2)).toEqual(['дрон', null]);
    expect(shown('results')).toBe('c');
  });

  it('a like shows at once, on every view, and is saved; quick presses end in the last wish', async () => {
    const { library, player, shown, state } = setup();
    player.setAccount('ann');
    await settle();
    const answers: (() => void)[] = [];
    library.setLiked.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    player.toggleLike(id('a'));
    expect(state().liked).toEqual({ a: true, b: true });
    expect(shown('liked')).toBe('ab');
    player.toggleLike(id('a'));
    player.toggleLike(id('a'));
    player.toggleLike(id('a')); // the last wish: not liked
    expect(library.setLiked.mock.calls).toEqual([['a', true]]);
    answers[0]!();
    await settle();
    expect(library.setLiked.mock.calls).toEqual([['a', true], ['a', false]]);
    answers[1]!();
    await settle();
    expect(library.setLiked).toHaveBeenCalledTimes(2);
    expect(shown('liked')).toBe('b');
  });

  it('a like that was not saved goes back, with a word about it', async () => {
    const { library, player, shown, state } = setup();
    player.setAccount('ann');
    await settle();
    library.setLiked.mockRejectedValueOnce(new Error('offline'));
    player.toggleLike(id('b'));
    expect(shown('liked')).toBe('');
    await settle();
    expect(state().liked).toEqual({ b: true });
    expect(shown('liked')).toBe('b');
    expect(state().library!.likeFailed).toBe(true);
    player.toggleLike(id('b'));
    await settle();
    expect(state().library!.likeFailed).toBe(false);
    expect(state().liked).toEqual({});
  });

  it('the queue shows the tracks of the player', async () => {
    const { music, player, state } = setup();
    player.setAccount('ann');
    await settle();
    player.playTrack(id('a'));
    player.enqueue(id('c'));
    player.enqueue(id('c'));
    expect(state().queue.items.map((item) => item.track.id)).toEqual(['a', 'c', 'c']);
    expect(state().queue.currentIndex).toBe(0);
    player.removeEntry(state().queue.items[1]!.id);
    expect(state().queue.items).toHaveLength(2);
    music.useCases.toggleLike();
    expect(state().liked).toMatchObject({ a: true });
  });

  it('another account, or none: silence, and nothing of the previous one is left or comes late', async () => {
    const { library, player, controls, state, shown } = setup();
    player.setAccount('ann');
    await settle();
    player.playTrack(id('a'));
    let late!: (value: LibraryPage) => void;
    library.search.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    );
    player.setQuery('трек');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);

    library.search.mockResolvedValueOnce(page('x'));
    library.liked.mockResolvedValueOnce(page(''));
    player.setAccount('bob');
    expect(controls.getState()).toMatchObject({ phase: 'idle', queue: { items: [] } });
    expect(state()).toMatchObject({ liked: {}, queue: { items: [] }, library: { query: '', signedIn: true } });
    late(page('abc', { liked: 'abc' }));
    await settle();
    expect(shown('results')).toBe('x');
    expect(state().liked).toEqual({});
    player.setAccount(null);
    expect(state().library).toMatchObject({ signedIn: false, results: { tracks: [] } });
  });

  it('401 is told to whoever owns the session', async () => {
    const { library, player, onSignedOut } = setup();
    library.search.mockRejectedValueOnce(new MusicSignedOutError());
    player.setAccount('ann');
    await settle();
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });

  it('after dispose nothing happens any more', async () => {
    const { library, music, player } = setup();
    player.setAccount('ann');
    await settle();
    player.setQuery('дрон');
    music.dispose();
    music.dispose();
    player.setAccount('bob');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(library.search).toHaveBeenCalledTimes(1);
  });
});
