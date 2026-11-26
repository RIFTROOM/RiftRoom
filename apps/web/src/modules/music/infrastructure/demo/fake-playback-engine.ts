import type { PlaybackSessionPort, PlaybackState } from '../../application/ports/playback-session.port';

/*
 * FakePlaybackEngine — the demo playback session, a stand-in, NOT the PlaybackEngine (ADR-0004). It
 * plays nothing: no audio element, no Web Audio, no streaming, no clock. It proves, before the real
 * engine arrives, that the Workspace never touches the lifecycle of a long-lived service when Music
 * moves between the Dock and the Stage (ROADMAP 4; ADR-0006).
 * Created once per app by the demo adapter set (composition root), outside React; disposed only
 * with the app.
 */

export interface FakePlaybackEngine extends PlaybackSessionPort {
  /** Live listeners (leak checks). */
  readonly subscriberCount: number;
  readonly disposed: boolean;
  /** Releases every listener; later commands are ignored. Idempotent. */
  dispose(): void;
}

/** Process-wide counters: how many engines were created / disposed (tests read deltas). */
export const fakePlaybackEngineLifecycle = { created: 0, disposed: 0 };

let sequence = 0;

/** Paused at 2:48 — where the demo queue's first track ("Midnight Echo", 6:21) was left. */
export const DEMO_START: PlaybackState = { status: 'paused', positionMs: 168_000 };

export function createFakePlaybackEngine(initial: Partial<PlaybackState> = {}): FakePlaybackEngine {
  fakePlaybackEngineLifecycle.created += 1;
  sequence += 1;
  const id = `fake-engine-${sequence}`;
  let state: PlaybackState = { ...DEMO_START, ...initial };
  const listeners = new Set<() => void>();
  let disposed = false;
  return {
    id,
    getState: () => state,
    subscribe(listener) {
      if (disposed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    togglePlayback() {
      if (disposed) return;
      state = { ...state, status: state.status === 'playing' ? 'paused' : 'playing' };
      for (const listener of listeners) listener();
    },
    get subscriberCount() {
      return listeners.size;
    },
    get disposed() {
      return disposed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      fakePlaybackEngineLifecycle.disposed += 1;
    },
  };
}
