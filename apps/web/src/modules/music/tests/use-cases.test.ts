import { describe, expect, it, vi } from 'vitest';
import type { MusicApiPort } from '../application/ports/music-api.port';
import type { PlaybackSessionPort } from '../application/ports/playback-session.port';
import { createMusicStore } from '../application/state/music-store';
import { createMusicUseCases } from '../application/use-cases/music-use-cases';
import { createQueue, EMPTY_QUEUE, type MusicQueue } from '../domain/queue';
import { createTrack, type Track } from '../domain/track';
import { createMusicModule } from '../music.module';

const track = (id: string): Track => {
  const result = createTrack({ id, title: `Track ${id}`, artists: ['Artist'], durationMs: 200_000 });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const queue: MusicQueue = (() => {
  const result = createQueue({ items: [{ id: 'q1', track: track('t1') }, { id: 'q2', track: track('t2') }], currentIndex: 0 });
  if (!result.ok) throw new Error(result.error);
  return result.value;
})();

/** In-memory session double that counts its listeners. */
function fakeSession(): PlaybackSessionPort & { readonly listeners: number } {
  let state = { status: 'paused' as const as 'paused' | 'playing', positionMs: 1000 };
  const listeners = new Set<() => void>();
  return {
    id: 'session-1',
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    togglePlayback() {
      state = { ...state, status: state.status === 'playing' ? 'paused' : 'playing' };
      for (const listener of listeners) listener();
    },
    get listeners() {
      return listeners.size;
    },
  };
}

function setup({ fail = false }: { fail?: boolean } = {}) {
  let failing = fail;
  const getQueue = vi.fn(async () => {
    if (failing) throw new Error('offline');
    return queue;
  });
  const api: MusicApiPort = { getQueue };
  const playback = fakeSession();
  const store = createMusicStore();
  const useCases = createMusicUseCases({ api, playback, store });
  return { api, getQueue, playback, store, useCases, recover: () => (failing = false) };
}

describe('loadMusic', () => {
  it('loads the queue once (loading → ready); later calls do not hit the port', async () => {
    const { store, useCases, getQueue } = setup();
    const pending = useCases.loadMusic();
    expect(store.getState().queueStatus).toBe('loading');
    await pending;
    await useCases.loadMusic();
    expect(store.getState()).toMatchObject({ queueStatus: 'ready', queue });
    expect(getQueue).toHaveBeenCalledTimes(1);
  });

  it('concurrent calls share one request', async () => {
    const { useCases, getQueue } = setup();
    await Promise.all([useCases.loadMusic(), useCases.loadMusic()]);
    expect(getQueue).toHaveBeenCalledTimes(1);
  });

  it('an adapter failure is an error state (empty queue); the next call fetches again', async () => {
    const { store, useCases, getQueue, recover } = setup({ fail: true });
    await useCases.loadMusic();
    expect(store.getState()).toMatchObject({ queueStatus: 'error', queue: EMPTY_QUEUE });
    recover();
    await useCases.loadMusic();
    expect(store.getState()).toMatchObject({ queueStatus: 'ready', queue });
    expect(getQueue).toHaveBeenCalledTimes(2);
  });
});

describe('playback', () => {
  it('reads the session state and toggles play / pause through the port', () => {
    const { useCases, playback } = setup();
    expect(useCases.readPlayback()).toBe(playback.getState());
    useCases.togglePlayback();
    expect(useCases.readPlayback().status).toBe('playing');
  });

  it('subscriptions reach the session and are released one by one (idempotent)', () => {
    const { useCases, playback } = setup();
    const listener = vi.fn();
    const unsubscribe = useCases.subscribeToPlayback(listener);
    expect(playback.listeners).toBe(1);
    useCases.togglePlayback();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    unsubscribe();
    expect(playback.listeners).toBe(0);
  });
});

describe('toggleLike', () => {
  it('likes and unlikes the current track (library state, not playback)', async () => {
    const { store, useCases, playback } = setup();
    await useCases.loadMusic();
    const before = playback.getState();
    useCases.toggleLike();
    expect(store.getState().liked).toEqual({ t1: true });
    useCases.toggleLike();
    expect(store.getState().liked).toEqual({});
    expect(playback.getState()).toBe(before);
  });

  it('nothing to like before the queue has loaded', () => {
    const { store, useCases } = setup();
    useCases.toggleLike();
    expect(store.getState().liked).toEqual({});
  });
});

describe('dispose', () => {
  it('releases every subscription it handed out; later commands and subscriptions are ignored', () => {
    const { useCases, playback } = setup();
    useCases.subscribeToPlayback(vi.fn());
    useCases.subscribeToPlayback(vi.fn());
    expect(playback.listeners).toBe(2);
    useCases.dispose();
    useCases.dispose();
    expect(playback.listeners).toBe(0);
    useCases.subscribeToPlayback(vi.fn());
    expect(playback.listeners).toBe(0);
    useCases.togglePlayback();
    expect(playback.getState().status).toBe('paused');
  });

  it('drops a queue that arrives after dispose', async () => {
    const { store, useCases } = setup();
    const pending = useCases.loadMusic();
    useCases.dispose();
    await pending;
    expect(store.getState()).toMatchObject({ queueStatus: 'loading', queue: EMPTY_QUEUE });
  });
});

describe('createMusicModule', () => {
  it('starts loading at once, exposes the session identity, and never disposes the session', async () => {
    const playback = fakeSession();
    const music = createMusicModule({ api: { getQueue: async () => queue }, playback });
    expect(music.playbackSessionId).toBe('session-1');
    await vi.waitFor(() => expect(music.store.getState().queueStatus).toBe('ready'));
    music.useCases.subscribeToPlayback(vi.fn());
    music.dispose();
    expect(playback.listeners).toBe(0);
    // The session is still usable: it belongs to the composition root, not to the module.
    playback.togglePlayback();
    expect(playback.getState().status).toBe('playing');
  });
});
