/*
 * FakePlaybackEngine — a test stand-in, NOT the PlaybackEngine (ADR-0004). It plays nothing: no
 * audio element, no Web Audio, no streaming. It exists to prove, before the real engine arrives,
 * that the Workspace never touches the lifecycle of a long-lived service when Music moves between
 * the Dock and the Stage (ROADMAP 4: "переміщення не перемонтовує engine-лічильник поза React").
 * Created once by the composition root, outside React; disposed only with the app.
 */

export interface FakePlaybackState {
  /** Interface state only — nothing is audible. */
  readonly isPlaying: boolean;
  readonly liked: boolean;
  /** 0–100, static (no clock). */
  readonly progress: number;
  readonly positionLabel: string;
}

export interface FakePlaybackEngine {
  /** Stable identity for the whole app lifetime. */
  readonly id: string;
  getState(): FakePlaybackState;
  /** For useSyncExternalStore; every subscription is counted (leak checks). */
  subscribe(listener: () => void): () => void;
  togglePlaying(): void;
  toggleLiked(): void;
  readonly subscriberCount: number;
  readonly disposed: boolean;
  dispose(): void;
}

/** Process-wide counters: how many engines were created / disposed (tests read deltas). */
export const fakePlaybackEngineLifecycle = { created: 0, disposed: 0 };

let sequence = 0;

export function createFakePlaybackEngine(initial: Partial<FakePlaybackState> = {}): FakePlaybackEngine {
  fakePlaybackEngineLifecycle.created += 1;
  sequence += 1;
  const id = `fake-engine-${sequence}`;
  let state: FakePlaybackState = { isPlaying: false, liked: false, progress: 44, positionLabel: '2:48', ...initial };
  const listeners = new Set<() => void>();
  let disposed = false;
  const update = (next: Partial<FakePlaybackState>) => {
    if (disposed) return;
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  return {
    id,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    togglePlaying: () => update({ isPlaying: !state.isPlaying }),
    toggleLiked: () => update({ liked: !state.liked }),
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
