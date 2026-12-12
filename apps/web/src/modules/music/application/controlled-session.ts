import type { PlaybackControlPort } from '../../playback';
import type { PlaybackSessionPort, PlaybackState } from './ports/playback-session.port';

/** The Music module's PlaybackSessionPort over the real player: the same play / pause every Music view already uses. */
export function createControlledSession(controls: PlaybackControlPort): PlaybackSessionPort {
  let state: PlaybackState = { status: 'paused', positionMs: 0 };
  return {
    id: controls.engineId,
    getState() {
      const { wantsPlay, positionMs } = controls.getState();
      const status = wantsPlay ? 'playing' : 'paused';
      // The same object until it changes (useSyncExternalStore).
      if (state.status !== status || state.positionMs !== positionMs) state = { status, positionMs };
      return state;
    },
    subscribe: (listener) => controls.subscribe(listener),
    togglePlayback: () => controls.toggle(),
  };
}
