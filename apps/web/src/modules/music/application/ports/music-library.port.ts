import type { Lyrics } from '../../domain/lyrics';
import type { Track, TrackId } from '../../domain/track';

export interface LibraryTrack {
  readonly track: Track;
  readonly liked: boolean;
}

export interface LibraryPage {
  readonly tracks: readonly LibraryTrack[];
  /** null on the last page. */
  readonly nextCursor: string | null;
}

export interface LibraryCallOptions {
  readonly signal?: AbortSignal;
}

/** The API has no session for this tab any more (401). */
export class MusicSignedOutError extends Error {
  constructor() {
    super('The session has ended');
    this.name = 'MusicSignedOutError';
  }
}

/** The catalogue and the account's own "liked" and "recently played". Rejects with MusicSignedOutError, or anything else for "try later". */
export interface MusicLibraryPort {
  /** An empty query lists the whole catalogue. */
  search(query: string, cursor: string | null, options?: LibraryCallOptions): Promise<LibraryPage>;
  /** Newest like first. */
  liked(cursor: string | null, options?: LibraryCallOptions): Promise<LibraryPage>;
  setLiked(trackId: TrackId, liked: boolean): Promise<void>;
  /** Last played first, each track once. */
  recent(cursor: string | null, options?: LibraryCallOptions): Promise<LibraryPage>;
  /** The track has just started. */
  recordPlayed(trackId: TrackId): Promise<void>;
  /** null — the track has no text. */
  lyrics(trackId: TrackId, options?: LibraryCallOptions): Promise<Lyrics | null>;
}
