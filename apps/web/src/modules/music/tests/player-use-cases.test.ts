import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lyrics } from '../domain/lyrics';
import { id, ids, page, settle, setup } from './setup';

async function signedIn() {
  const context = setup();
  context.use.setAccount('ann');
  await settle();
  return context;
}

describe('player use cases', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('a press on a track plays its list from there; on the playing one — pauses it', async () => {
    const { use, controls, queued, state } = await signedIn();
    use.playList(ids('abc'), id('b'));
    expect(queued()).toBe('abc');
    expect(state().queue.currentIndex).toBe(1);
    expect(controls.getState().wantsPlay).toBe(true);
    use.playList(ids('abc'), id('b'));
    expect(controls.getState().wantsPlay).toBe(false);
    use.playList(ids('abc'), id('zzz'));
    expect(state().queue.currentIndex).toBe(1);
  });

  it('"play all" begins with the first track, or anywhere when shuffled', async () => {
    const { use, state } = await signedIn();
    use.playAll([]);
    expect(state().queue.items).toEqual([]);
    use.playAll(ids('abc'));
    expect(state().queue.currentIndex).toBe(0);
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    use.toggleShuffle();
    use.playAll(ids('abc'));
    expect(state().queue.currentIndex).toBe(2);
  });

  it('the queue shows the tracks of the player; adding never starts sound', async () => {
    const { use, controls, queued, state } = await signedIn();
    use.enqueue(id('a'));
    use.enqueue(id('c'));
    use.enqueueNext(id('b'));
    expect(queued()).toBe('abc');
    expect(state().note?.kind).toBe('queued-next');
    expect(controls.getState().wantsPlay).toBe(false);
    use.removeEntry(state().queue.items[1]!.id);
    expect(queued()).toBe('ac');
    use.playEntry(state().queue.items[1]!.id);
    expect(state().queue.currentIndex).toBe(1);
    use.playEntry(state().queue.items[1]!.id);
    expect(controls.getState().wantsPlay).toBe(false);
  });

  it('a queue that was put in place before its tracks are known appears with them', async () => {
    const { use, controls, queued } = setup();
    use.setAccount('ann');
    controls.setQueue(['a', 'b'], { autoplay: false });
    expect(queued()).toBe('');
    await settle();
    expect(queued()).toBe('ab');
  });

  it('a started track is recorded once and is the first of "recently played"; a pause changes nothing', async () => {
    const { library, use, controls, shown } = await signedIn();
    use.playList(ids('abc'), id('a'));
    expect(library.recordPlayed).not.toHaveBeenCalled();
    controls.set({ phase: 'playing' });
    controls.set({ phase: 'paused' });
    controls.set({ phase: 'playing' });
    expect(library.recordPlayed.mock.calls).toEqual([['a']]);
    expect(shown('recent')).toBe('ac');
  });

  it('the picture behind the page is the cover of what sounds: from the first sound, through a pause, until the queue ends', async () => {
    const { library, use, controls, state } = setup();
    library.search.mockResolvedValueOnce(page('ab', { more: { coverUrl: '/cover' } }));
    library.recent.mockResolvedValueOnce(page(''));
    library.liked.mockResolvedValueOnce(page(''));
    use.setAccount('ann');
    await settle();
    use.playList(ids('ab'), id('a'));
    expect(state().backdropUrl).toBeNull();
    controls.set({ phase: 'playing' });
    expect(state().backdropUrl).toBe('/cover');
    controls.set({ phase: 'paused' });
    await settle();
    expect(state().backdropUrl).toBe('/cover');
    // One track ends and the next one is already on its way.
    controls.set({ phase: 'ended' });
    controls.set({ phase: 'loading', queue: { ...controls.getState().queue, currentIndex: 1 } });
    await settle();
    expect(state().backdropUrl).toBe('/cover');
    controls.set({ phase: 'ended' });
    await settle();
    expect(state().backdropUrl).toBeNull();
  });

  it('mute goes back to the volume it was; from silence — to an audible one', async () => {
    const { use, controls } = await signedIn();
    use.setVolume(0.4);
    use.toggleMute();
    expect(controls.getState().volume).toBe(0);
    use.toggleMute();
    expect(controls.getState().volume).toBe(0.4);
  });

  it('shuffle and repeat are said aloud', async () => {
    const { use, controls, state } = await signedIn();
    use.toggleShuffle();
    expect(state().note).toMatchObject({ kind: 'shuffle-on' });
    use.toggleRepeat();
    expect(controls.getState()).toMatchObject({ shuffled: true, repeatOne: true });
    const { id: first } = state().note!;
    use.toggleRepeat();
    expect(state().note).toEqual({ id: first + 1, kind: 'repeat-off' });
  });

  it('a session that has ended is told once', async () => {
    const { controls, onSignedOut } = await signedIn();
    controls.set({ error: 'signed-out', phase: 'paused' });
    controls.set({ positionMs: 5 });
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });
});

async function withText() {
  const context = setup();
  context.library.search.mockResolvedValueOnce(page('ab', { more: { hasLyrics: true } }));
  context.library.recent.mockResolvedValueOnce(page(''));
  context.library.liked.mockResolvedValueOnce(page(''));
  context.use.setAccount('ann');
  await settle();
  context.use.playList(ids('ab'), id('a'));
  return context;
}

describe('the text of the current track', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('is asked for once; a line starts the track from there', async () => {
    const { library, use, state, controls } = await withText();
    await use.loadText();
    await use.loadText();
    expect(library.lyrics).toHaveBeenCalledTimes(1);
    expect(state().text).toMatchObject({ trackId: 'a', status: 'ready', lyrics: { synced: true } });
    controls.pause();
    use.playFromLine(12_000);
    expect(controls.getState()).toMatchObject({ positionMs: 12_000, wantsPlay: true });
  });

  it('a track without one is not asked about', async () => {
    const { library, use, state } = await signedIn();
    use.playList(ids('a'), id('a'));
    await use.loadText();
    expect(library.lyrics).not.toHaveBeenCalled();
    expect(state().text).toEqual({ trackId: 'a', status: 'none', lyrics: null });
  });

  it('a failure can be tried again; a late text of the previous track is dropped', async () => {
    const { library, use, state } = await withText();
    library.lyrics.mockRejectedValueOnce(new Error('offline'));
    await use.loadText();
    expect(state().text?.status).toBe('error');
    let late!: (value: Lyrics) => void;
    library.lyrics.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    );
    const slow = use.loadText();
    use.playList(ids('ab'), id('b'));
    await use.loadText();
    late({ synced: false, lines: [] });
    await slow;
    expect(state().text).toMatchObject({ trackId: 'b', status: 'ready', lyrics: { synced: true } });
  });
});
