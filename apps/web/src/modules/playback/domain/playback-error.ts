/**
 * Why a track does not play — what the interface can honestly say about it:
 * - `signed-out` the session has ended; `unavailable` the track is gone (withdrawn) — retrying does not help;
 * - `network` the server or the connection; `unsupported` this browser has no driver or no codec; `decode` a broken file.
 */
export type PlaybackErrorCode = 'signed-out' | 'unavailable' | 'network' | 'unsupported' | 'decode';

/** Thrown by the resolver and the drivers; anything else counts as `network`. */
export class PlaybackError extends Error {
  constructor(readonly code: PlaybackErrorCode) {
    super(`Playback failed: ${code}`);
    this.name = 'PlaybackError';
  }
}

export const errorCodeOf = (error: unknown): PlaybackErrorCode => (error instanceof PlaybackError ? error.code : 'network');
