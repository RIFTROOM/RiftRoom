import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicSignedOutError, type LibraryPage } from '../application/ports/music-library.port';
import { SEARCH_DELAY_MS } from '../application/use-cases/library-use-cases';
import { id, ids, page, settle, setup } from './setup';

describe('library use cases', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('a guest has no library and asks the API for nothing', async () => {
    const { library, playlists, use, state } = setup();
    use.setAccount(null);
    use.setQuery('дрон');
    use.playList(ids('a'), id('a'));
    use.loadMore('catalogue');
    use.reloadPlaylists();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(library.search).not.toHaveBeenCalled();
    expect(playlists.list).not.toHaveBeenCalled();
    expect(state()).toMatchObject({ signedIn: false, query: '', queue: { items: [] } });
  });

  it('signing in loads every shelf and the playlists once; nothing plays', async () => {
    const { library, playlists, use, shown, state, controls } = setup();
    use.setAccount('ann');
    use.setAccount('ann');
    await settle();
    expect([shown('catalogue'), shown('liked'), shown('recent'), shown('results')]).toEqual(['abc', 'b', 'c', '']);
    expect(state().liked).toEqual({ b: true });
    expect(state().playlists).toMatchObject({ status: 'ready', items: [{ id: 'p1' }] });
    for (const call of [library.search, library.liked, library.recent, playlists.list]) expect(call).toHaveBeenCalledTimes(1);
    expect(controls.getState()).toMatchObject({ phase: 'idle', wantsPlay: false });
  });

  it('searches when the typing stops, trims the query, and drops the answer of an older search', async () => {
    const { library, use, shown, state } = setup();
    use.setAccount('ann');
    await settle();
    const answers: ((value: LibraryPage) => void)[] = [];
    library.search.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    for (const text of ['д', 'др', 'дрон ']) use.setQuery(text);
    expect(state().shelves.results.status).toBe('loading');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    expect(library.search).toHaveBeenCalledTimes(2);
    expect(library.search.mock.lastCall!.slice(0, 2)).toEqual(['дрон', null]);
    use.setQuery('кроки');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    expect(library.search.mock.calls[1]![2]!.signal!.aborted).toBe(true);
    answers[1]!(page('c'));
    answers[0]!(page('a'));
    await settle();
    expect(shown('results')).toBe('c');
    expect(shown('catalogue')).toBe('abc');
  });

  it('an emptied search field empties the results and asks for nothing', async () => {
    const { library, use, shown, state } = setup();
    use.setAccount('ann');
    use.setQuery('дрон');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    expect(shown('results')).toBe('abc');
    use.setQuery('');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    expect(state().shelves.results).toEqual({ status: 'idle', tracks: [], hasMore: false });
    expect(library.search).toHaveBeenCalledTimes(2);
  });

  it('pages without repeating a track; a failed page keeps the list and can be asked again', async () => {
    const { library, use, shown, state } = setup();
    library.search.mockResolvedValueOnce(page('ab', { nextCursor: 'after-b' }));
    use.setAccount('ann');
    await settle();
    expect(state().shelves.catalogue.hasMore).toBe(true);
    library.search.mockRejectedValueOnce(new Error('offline'));
    use.loadMore('catalogue');
    await settle();
    expect(state().shelves.catalogue.status).toBe('error');
    expect(shown('catalogue')).toBe('ab');
    library.search.mockResolvedValueOnce(page('bc'));
    use.loadMore('catalogue');
    await settle();
    expect(library.search.mock.lastCall!.slice(0, 2)).toEqual(['', 'after-b']);
    expect(shown('catalogue')).toBe('abc');
    expect(state().shelves.catalogue).toMatchObject({ status: 'ready', hasMore: false });
  });

  it('a failed new search is retried as a new search, not as the next page of the old one', async () => {
    const { library, use, shown } = setup();
    use.setAccount('ann');
    use.setQuery('кроки');
    library.search.mockResolvedValueOnce(page('ab', { nextCursor: 'after-b' }));
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    library.search.mockRejectedValueOnce(new Error('offline'));
    use.setQuery('дрон');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    library.search.mockResolvedValueOnce(page('c'));
    use.loadMore('results');
    await settle();
    expect(library.search.mock.lastCall!.slice(0, 2)).toEqual(['дрон', null]);
    expect(shown('results')).toBe('c');
  });

  it('a like shows at once, on every view, and is saved; quick presses end in the last wish', async () => {
    const { library, use, shown, state } = setup();
    use.setAccount('ann');
    await settle();
    const answers: (() => void)[] = [];
    library.setLiked.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    use.toggleLike(id('a'));
    expect(state().liked).toEqual({ a: true, b: true });
    expect(shown('liked')).toBe('ab');
    use.toggleLike(id('a'));
    use.toggleLike(id('a'));
    use.toggleLike(id('a')); // the last wish: not liked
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
    const { library, use, shown, state } = setup();
    use.setAccount('ann');
    await settle();
    library.setLiked.mockRejectedValueOnce(new Error('offline'));
    use.toggleLike(id('b'));
    expect(shown('liked')).toBe('');
    await settle();
    expect(state().liked).toEqual({ b: true });
    expect(shown('liked')).toBe('b');
    expect(state().note?.kind).toBe('like-failed');
  });

  it('another account, or none: silence, and nothing of the previous one is left or comes late', async () => {
    const { library, use, controls, state, shown } = setup();
    use.setAccount('ann');
    await settle();
    use.playList(ids('abc'), id('a'));
    let late!: (value: LibraryPage) => void;
    library.search.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    );
    use.setQuery('трек');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);

    library.search.mockResolvedValueOnce(page('x'));
    library.liked.mockResolvedValueOnce(page(''));
    use.setAccount('bob');
    expect(controls.getState()).toMatchObject({ phase: 'idle', queue: { items: [] } });
    expect(state()).toMatchObject({ signedIn: true, liked: {}, query: '', queue: { items: [] }, playlists: { items: [] } });
    late(page('abc', { liked: 'abc' }));
    await settle();
    expect(shown('catalogue')).toBe('x');
    expect(shown('results')).toBe('');
    expect(state().liked).toEqual({});
    use.setAccount(null);
    expect(state()).toMatchObject({ signedIn: false, shelves: { catalogue: { tracks: [] } } });
  });

  it('401 is told to whoever owns the session', async () => {
    const { library, use, onSignedOut } = setup();
    library.search.mockRejectedValueOnce(new MusicSignedOutError());
    use.setAccount('ann');
    await settle();
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });

  it('after dispose nothing happens any more', async () => {
    const { library, music, use, controls, queued } = setup();
    use.setAccount('ann');
    await settle();
    use.setQuery('дрон');
    music.dispose();
    music.dispose();
    use.setAccount('bob');
    controls.enqueue('a');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(library.search).toHaveBeenCalledTimes(1);
    expect(queued()).toBe('');
  });
});
