import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { MusicState } from '../../modules/music';
import { createNowPlayingFromMusic } from './now-playing';

const track = (id: string, durationMs: number | null) => ({ id, title: `T ${id}`, artists: ['A', 'B'], durationMs }) as unknown as MusicState['queue']['items'][number]['track'];

function musicStore(state: Partial<MusicState> = {}) {
  return createStore<MusicState>(() => ({ queue: { items: [], currentIndex: null }, queueStatus: 'idle', liked: {}, ...state }) as MusicState);
}

describe('createNowPlayingFromMusic (Social ↔ Music through a port, rule F2)', () => {
  it('nothing loaded → null; otherwise the current entry as a track attachment', () => {
    const store = musicStore();
    const port = createNowPlayingFromMusic({ store });
    expect(port.current()).toBeNull();
    store.setState({
      queue: {
        items: [
          { id: 'q1', track: track('t1', 1000) },
          { id: 'q2', track: track('t2', null) },
        ],
        currentIndex: 1,
      } as unknown as MusicState['queue'],
    });
    expect(port.current()).toEqual({ kind: 'track', title: 'T t2', artist: 'A, B', durationMs: null });
  });

  it('notifies on queue changes only, and unsubscribes', () => {
    const store = musicStore();
    const port = createNowPlayingFromMusic({ store });
    const listener = vi.fn();
    const unsubscribe = port.subscribe(listener);
    store.setState({ liked: {} });
    expect(listener).not.toHaveBeenCalled();
    store.setState({ queue: { items: [{ id: 'q1', track: track('t1', 1) }], currentIndex: 0 } as unknown as MusicState['queue'] });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.setState({ queue: { items: [], currentIndex: null } });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
