import { createStore, type StoreApi } from 'zustand/vanilla';
import { EMPTY_QUEUE, type MusicQueue } from '../../domain/queue';
import type { TrackId } from '../../domain/track';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Application state of Music, outside React (zustand/vanilla — rule L4; ADR-0006): it survives the
 * surface remounting on every move. Playback is NOT copied here — the playback session is its single
 * source of truth. "Liked" is the user's opinion of a track (library), not playback, so it lives
 * here; in memory until a library port exists.
 */
export interface MusicState {
  readonly queue: MusicQueue;
  readonly queueStatus: LoadStatus;
  readonly liked: Readonly<Partial<Record<TrackId, true>>>;
}

export type MusicStore = StoreApi<MusicState>;

export function createMusicStore(): MusicStore {
  return createStore<MusicState>(() => ({ queue: EMPTY_QUEUE, queueStatus: 'idle', liked: {} }));
}
