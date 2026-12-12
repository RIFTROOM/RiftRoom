import type { PlaybackDescriptor } from '@riftroom/contracts';

/** "How do I play this track?" — asked of the backend (`resolvePlayback`) before every load, so access is checked again. */
export interface PlaybackResolver {
  /** Rejects with PlaybackError (`signed-out`, `unavailable`, `network`). */
  resolve(trackId: string, options: { readonly signal: AbortSignal }): Promise<PlaybackDescriptor>;
}
