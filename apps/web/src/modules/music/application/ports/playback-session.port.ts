/*
 * The Music module's view of playback — what it reads and asks for, nothing about HOW sound is made.
 * Implemented today by the demo session (no audio); later by an adapter over the PlaybackEngine of
 * the `playback` module (ADR-0004 §5), wired by the composition root.
 *
 * Lifecycle: the session belongs to whoever created it (the composition root), lives for the whole
 * app and is never created or disposed by the Music module, React or the Workspace (ADR-0006).
 */

export type PlaybackStatus = 'paused' | 'playing';

export interface PlaybackState {
  readonly status: PlaybackStatus;
  /** Position in the current track; a snapshot (the demo session has no clock). */
  readonly positionMs: number;
}

export interface PlaybackSessionPort {
  /** Stable for the whole session: proves no move re-created it. */
  readonly id: string;
  /** Same object until the state changes (a stable snapshot for useSyncExternalStore). */
  getState(): PlaybackState;
  /** Called after every change; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
  togglePlayback(): void;
}
