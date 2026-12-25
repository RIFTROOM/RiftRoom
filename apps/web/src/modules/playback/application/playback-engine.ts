import { createStore } from 'zustand/vanilla';
import { errorCodeOf, PlaybackError, type PlaybackErrorCode } from '../domain/playback-error';
import { IDLE, transition, type PlaybackEvent, type PlaybackMachine } from '../domain/playback-machine';
import { DriverRegistry } from './driver-registry';
import type { DriverEvent, DriverFactories, PlaybackDriver } from './ports/playback-driver.port';
import type { PlaybackResolver } from './ports/playback-resolver.port';

export interface EngineState extends PlaybackMachine {
  readonly trackId: string | null;
  readonly positionMs: number;
  readonly durationMs: number | null;
  readonly volume: number;
}

/** Commands come only from the active controller (LocalController). */
export interface PlaybackEngine {
  readonly id: string;
  getState(): EngineState;
  subscribe(listener: () => void): () => void;
  /** The track played to its end — not stopped, not replaced. */
  onEnded(listener: () => void): () => void;
  load(trackId: string, options: { readonly autoplay: boolean; readonly positionMs?: number }): void;
  play(): void;
  pause(): void;
  seek(positionMs: number): void;
  setVolume(volume: number): void;
  unload(): void;
  dispose(): void;
}

export interface PlaybackEngineOptions {
  readonly drivers: DriverFactories;
  readonly resolver: PlaybackResolver;
  /** Guards "one engine per tab" at run time: a second live one throws (on in development; a disposed one does not count). */
  readonly singleton?: boolean;
}

export class SecondPlaybackEngineError extends Error {
  constructor() {
    super('RIFTROOM: a second PlaybackEngine in one tab (rule F6) — the composition root creates the only one');
    this.name = 'SecondPlaybackEngineError';
  }
}

/** So long without sound, the API is asked whether it is still there. */
export const STALL_MS = 8_000;

let liveSingletons = 0;
let sequence = 0;

/**
 * PlaybackEngine — the tab's ONE player (ADR-0004 §5): outside React, outside the router, unaware of where Music is shown.
 * It resolves a track, gives it to the driver of its provider and keeps the state; sound starts only on `play` or on a
 * `load` with autoplay, both of which begin with a user's action.
 */
export function createPlaybackEngine({ drivers: factories, resolver, singleton = false }: PlaybackEngineOptions): PlaybackEngine {
  if (singleton) {
    if (liveSingletons > 0) throw new SecondPlaybackEngineError();
    liveSingletons += 1;
  }
  sequence += 1;
  const id = `playback-engine-${sequence}`;
  const store = createStore<EngineState>(() => ({ ...IDLE, trackId: null, positionMs: 0, durationMs: null, volume: 1 }));
  const drivers = new DriverRegistry(factories);
  const endedListeners = new Set<() => void>();
  let driver: PlaybackDriver | null = null;
  let unsubscribeDriver: (() => void) | null = null;
  let request = new AbortController();
  let disposed = false;
  let stall: ReturnType<typeof setTimeout> | undefined;

  // A browser that loses the connection in the middle of a track may retry for minutes without an `error` (Chrome does).
  const offStall = store.subscribe((now, before) => {
    if (now.phase === before.phase && now.trackId === before.trackId) return;
    clearTimeout(stall);
    stall = now.phase === 'buffering' ? setTimeout(() => void checkStall(request), STALL_MS) : undefined;
  });

  /** A slow line goes on waiting; a lost one is an error the user can see, and its late data may not start the sound. */
  async function checkStall(of: AbortController): Promise<void> {
    const mine = stall;
    const { trackId } = store.getState();
    const stillWaiting = () => stall === mine && of === request && !of.signal.aborted && !disposed;
    if (trackId === null) return;
    try {
      await resolver.resolve(trackId, { signal: of.signal });
      if (stillWaiting()) stall = setTimeout(() => void checkStall(of), STALL_MS);
    } catch (reason) {
      if (!stillWaiting()) return;
      driver?.unload();
      dispatch({ type: 'failed', error: errorCodeOf(reason) });
    }
  }

  function dispatch(event: PlaybackEvent, change: Partial<Omit<EngineState, keyof PlaybackMachine>> = {}): void {
    const state = store.getState();
    const next = transition(state, event);
    if (next !== state || Object.keys(change).length > 0) store.setState({ phase: next.phase, wantsPlay: next.wantsPlay, error: next.error, ...change });
  }

  /** Where the driver is — not while something loads or after a failure: then the position to go on from is kept. */
  const position = () => {
    const { phase } = store.getState();
    const positionMs = phase === 'idle' || phase === 'loading' || phase === 'error' ? null : (driver?.positionMs() ?? null);
    return positionMs === null ? {} : { positionMs };
  };

  function onDriverEvent(event: DriverEvent): void {
    switch (event.type) {
      case 'position':
        store.setState(position());
        return;
      case 'failed':
        fail(event.error, request);
        return;
      case 'ended': {
        const before = store.getState().phase;
        dispatch(event, position());
        if (before !== 'ended' && store.getState().phase === 'ended') for (const listener of endedListeners) listener();
        return;
      }
      default:
        dispatch(event, position());
    }
  }

  function attach(next: PlaybackDriver): PlaybackDriver {
    if (driver !== next) {
      unsubscribeDriver?.();
      driver = next;
      unsubscribeDriver = next.subscribe(onDriverEvent);
    }
    next.setVolume(store.getState().volume);
    return next;
  }

  /** The position stays: "play" goes on from where it broke. */
  function fail(error: PlaybackErrorCode, of: AbortController): void {
    dispatch({ type: 'failed', error });
    const { trackId } = store.getState();
    if (trackId === null || (error !== 'network' && error !== 'unsupported')) return;
    // A media element says only "could not load it". The API says why: signed out, withdrawn, or really the network.
    resolver.resolve(trackId, { signal: of.signal }).catch((reason: unknown) => {
      if (of === request && !of.signal.aborted && store.getState().phase === 'error') store.setState({ error: errorCodeOf(reason) });
    });
  }

  async function load(trackId: string, { autoplay, positionMs = 0 }: { autoplay: boolean; positionMs?: number }): Promise<void> {
    if (disposed) return;
    request.abort();
    const mine = new AbortController();
    request = mine;
    driver?.unload();
    // Still inside the user's click.
    if (autoplay) drivers.prime();
    dispatch({ type: 'load', autoplay }, { trackId, positionMs, durationMs: null });
    try {
      const descriptor = await resolver.resolve(trackId, { signal: mine.signal });
      if (mine.signal.aborted) return;
      const next = drivers.get(descriptor.provider);
      if (!next) throw new PlaybackError('unsupported');
      const from = store.getState().positionMs;
      await attach(next).load(descriptor.media, { positionMs: from });
      if (mine.signal.aborted) return;
      const durationMs = next.durationMs();
      dispatch({ type: 'loaded' }, { durationMs });
      // Sought while it was loading: the driver has begun elsewhere.
      const wanted = store.getState().positionMs;
      if (wanted !== from) next.seek(Math.min(wanted, durationMs ?? wanted));
      if (store.getState().wantsPlay) start();
    } catch (error) {
      if (mine.signal.aborted) return;
      const code = errorCodeOf(error);
      // What the resolver itself has answered needs no second question.
      if (error instanceof PlaybackError && code === 'unsupported') fail(code, mine);
      else dispatch({ type: 'failed', error: code });
    }
  }

  function start(): void {
    dispatch({ type: 'play' });
    driver?.play();
  }

  return {
    id,
    getState: store.getState,
    subscribe: (listener) => store.subscribe(listener),
    onEnded(listener) {
      endedListeners.add(listener);
      return () => void endedListeners.delete(listener);
    },
    load: (trackId, options) => void load(trackId, options),
    play() {
      const { phase, trackId, positionMs } = store.getState();
      if (disposed || trackId === null) return;
      if (phase === 'error') void load(trackId, { autoplay: true, positionMs });
      else if (phase === 'loading') {
        drivers.prime();
        dispatch({ type: 'play' });
      } else if (phase !== 'playing' && phase !== 'buffering') start();
    },
    pause() {
      const { phase } = store.getState();
      dispatch({ type: 'pause' });
      if (phase === 'playing' || phase === 'buffering') driver?.pause();
    },
    seek(positionMs) {
      const { phase, durationMs } = store.getState();
      if (phase === 'idle' || !Number.isFinite(positionMs)) return;
      const target = Math.max(0, Math.min(positionMs, durationMs ?? positionMs));
      // While it loads the position is only kept: `load` goes to it as soon as there is something to seek in.
      if (phase !== 'error' && phase !== 'loading') driver?.seek(target);
      dispatch({ type: 'seek' }, { positionMs: target });
    },
    setVolume(volume) {
      if (!Number.isFinite(volume)) return;
      const next = Math.max(0, Math.min(1, volume));
      store.setState({ volume: next });
      driver?.setVolume(next);
    },
    unload() {
      request.abort();
      driver?.unload();
      dispatch({ type: 'unload' }, { trackId: null, positionMs: 0, durationMs: null });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (singleton) liveSingletons -= 1;
      request.abort();
      clearTimeout(stall);
      offStall();
      unsubscribeDriver?.();
      endedListeners.clear();
      drivers.dispose();
      driver = null;
    },
  };
}
