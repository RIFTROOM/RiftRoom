import type { PlaybackControlPort, PlaybackControlState, QueueEntry } from '../../playback';

/**
 * A PlaybackControlPort that keeps a queue and a wish to play, nothing more: the real controller is tested in its own
 * module, and both together in app/playback.integration.test.tsx. `set` — what the player reports by itself.
 */
export function createFakeControls(): PlaybackControlPort & { set(change: Partial<PlaybackControlState>): void } {
  let state: PlaybackControlState = {
    phase: 'idle',
    wantsPlay: false,
    error: null,
    positionMs: 0,
    durationMs: null,
    volume: 1,
    queue: { items: [], currentIndex: null },
    shuffled: false,
    repeatOne: false,
  };
  let last = 0;
  const listeners = new Set<() => void>();
  const set = (change: Partial<PlaybackControlState>) => {
    state = { ...state, ...change };
    for (const listener of listeners) listener();
  };
  const entry = (trackId: string): QueueEntry => {
    last += 1;
    return { id: `e${last}`, trackId };
  };
  const items = () => state.queue.items;
  return {
    set,
    engineId: 'fake-controls',
    setQueue: (trackIds, { index = 0, autoplay, positionMs = 0 }) => set({ phase: 'loading', wantsPlay: autoplay, positionMs, queue: { items: trackIds.map(entry), currentIndex: index } }),
    enqueueNext: (trackId) => set({ queue: { ...state.queue, items: items().toSpliced((state.queue.currentIndex ?? -1) + 1, 0, entry(trackId)) } }),
    setShuffled: (shuffled) => set({ shuffled }),
    setRepeatOne: (repeatOne) => set({ repeatOne }),
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    play: () => set({ wantsPlay: true }),
    pause: () => set({ wantsPlay: false }),
    toggle: () => set({ wantsPlay: !state.wantsPlay }),
    next: () => {},
    previous: () => {},
    seek: (positionMs) => set({ positionMs }),
    setVolume: (volume) => set({ volume }),
    playNow: (trackId) => set({ phase: 'loading', wantsPlay: true, queue: { items: [...items(), entry(trackId)], currentIndex: items().length } }),
    jumpTo: (id) => set({ wantsPlay: true, queue: { ...state.queue, currentIndex: items().findIndex((item) => item.id === id) } }),
    enqueue: (trackId) => set({ queue: { items: [...items(), entry(trackId)], currentIndex: state.queue.currentIndex ?? 0 } }),
    removeFromQueue: (id) => set({ queue: { ...state.queue, items: items().filter((item) => item.id !== id) } }),
    moveInQueue: () => {},
    clearUpcoming: () => {},
    stop: () => set({ phase: 'idle', wantsPlay: false, queue: { items: [], currentIndex: null } }),
  };
}
