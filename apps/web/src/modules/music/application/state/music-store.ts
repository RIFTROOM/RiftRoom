import { createStore, type StoreApi } from 'zustand/vanilla';
import { EMPTY_QUEUE, type MusicQueue } from '../../domain/queue';
import type { Track, TrackId } from '../../domain/track';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/** One list of the library, page by page. */
export interface TrackList {
  readonly status: LoadStatus;
  readonly tracks: readonly Track[];
  /** There is a next page. */
  readonly hasMore: boolean;
}

export const EMPTY_LIST: TrackList = { status: 'idle', tracks: [], hasMore: false };

/** The real library (Stage 8): the catalogue of the API, private to the signed-in account. */
export interface LibraryState {
  /** Nobody is signed in: there is nothing to show but the way to sign in. */
  readonly signedIn: boolean;
  /** What the search field holds; an empty query lists the whole catalogue. */
  readonly query: string;
  readonly results: TrackList;
  readonly liked: TrackList;
  /** The last change of "liked" could not be saved; the heart shows what the server has. */
  readonly likeFailed: boolean;
}

export const EMPTY_LIBRARY: LibraryState = { signedIn: false, query: '', results: EMPTY_LIST, liked: EMPTY_LIST, likeFailed: false };

/**
 * Application state of Music, outside React (zustand/vanilla — rule L4; ADR-0006): it survives the
 * surface remounting on every move. Playback is NOT copied here — the playback session is its single
 * source of truth. "Liked" is the user's opinion of a track (library), not playback, so it lives
 * here: in memory in the demo, saved by the library port otherwise.
 */
export interface MusicState {
  readonly queue: MusicQueue;
  readonly queueStatus: LoadStatus;
  readonly liked: Readonly<Partial<Record<TrackId, true>>>;
  /** null — the demo: a fixed queue, no library. */
  readonly library: LibraryState | null;
}

export type MusicStore = StoreApi<MusicState>;

export function createMusicStore(library: LibraryState | null = null): MusicStore {
  return createStore<MusicState>(() => ({ queue: EMPTY_QUEUE, queueStatus: library ? 'ready' : 'idle', liked: {}, library }));
}
