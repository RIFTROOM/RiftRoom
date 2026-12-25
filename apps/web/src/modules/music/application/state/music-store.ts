import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Lyrics } from '../../domain/lyrics';
import { EMPTY_QUEUE, type MusicQueue } from '../../domain/queue';
import type { Track, TrackId } from '../../domain/track';
import type { PlaylistSummary } from '../ports/playlist-library.port';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/** One list of the library, page by page. */
export interface TrackList {
  readonly status: LoadStatus;
  readonly tracks: readonly Track[];
  /** There is a next page. */
  readonly hasMore: boolean;
}

/** `results` — what the search has found; `catalogue` — everything. */
export type ShelfName = 'catalogue' | 'results' | 'liked' | 'recent';
export const SHELVES: readonly ShelfName[] = ['catalogue', 'results', 'liked', 'recent'];

export const EMPTY_LIST: TrackList = { status: 'idle', tracks: [], hasMore: false };

export interface OpenPlaylist {
  readonly id: string;
  /** Empty until it is known. */
  readonly title: string;
  /** `missing` — there is no such playlist (any more). */
  readonly status: 'loading' | 'ready' | 'error' | 'missing';
  readonly tracks: readonly Track[];
}

export interface TrackText {
  readonly trackId: TrackId;
  /** `none` — the track has no text. */
  readonly status: 'loading' | 'ready' | 'none' | 'error';
  readonly lyrics: Lyrics | null;
}

/** What has just happened, for a short note on the screen. */
export type MusicNote =
  | 'queued'
  | 'queued-next'
  | 'shuffle-on'
  | 'shuffle-off'
  | 'repeat-on'
  | 'repeat-off'
  | 'like-failed'
  | 'playlist-created'
  | 'playlist-removed'
  | 'playlist-track-added'
  | 'playlist-track-removed'
  | 'playlist-limit'
  | 'playlist-failed';

/**
 * Application state of Music, outside React (zustand/vanilla — rule L4; ADR-0006): it survives the surface remounting on
 * every move. Playback is NOT copied here — PlaybackControlPort is its single source of truth; `queue` is that queue
 * with the tracks behind its ids. Everything belongs to the signed-in account and is emptied with it.
 */
export interface MusicState {
  /** false — nobody is signed in: there is nothing to show but the way to sign in. */
  readonly signedIn: boolean;
  readonly queue: MusicQueue;
  readonly liked: Readonly<Partial<Record<TrackId, true>>>;
  /** What the search field holds. */
  readonly query: string;
  readonly shelves: Readonly<Record<ShelfName, TrackList>>;
  readonly playlists: { readonly status: LoadStatus; readonly items: readonly PlaylistSummary[] };
  /** The playlist on the screen. */
  readonly openPlaylist: OpenPlaylist | null;
  /** The text of the current track, once it was asked for. */
  readonly text: TrackText | null;
  /** The cover behind the interface: of the track that sounded last. A pause keeps it; the end of the queue does not. */
  readonly backdropUrl: string | null;
  /** The same note twice is two notes: `id` grows. */
  readonly note: { readonly id: number; readonly kind: MusicNote } | null;
}

export const EMPTY_MUSIC: MusicState = {
  signedIn: false,
  queue: EMPTY_QUEUE,
  liked: {},
  query: '',
  shelves: { catalogue: EMPTY_LIST, results: EMPTY_LIST, liked: EMPTY_LIST, recent: EMPTY_LIST },
  playlists: { status: 'idle', items: [] },
  openPlaylist: null,
  text: null,
  backdropUrl: null,
  note: null,
};

export type MusicStore = StoreApi<MusicState>;

export const createMusicStore = (): MusicStore => createStore<MusicState>(() => EMPTY_MUSIC);
