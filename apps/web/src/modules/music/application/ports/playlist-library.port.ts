export { PLAYLIST_TITLE_MAX_LENGTH } from '@riftroom/contracts';
import type { TrackId } from '../../domain/track';
import type { LibraryCallOptions, LibraryTrack } from './music-library.port';

export interface PlaylistSummary {
  readonly id: string;
  readonly title: string;
  readonly trackCount: number;
  /** The cover of its first track; null — none. */
  readonly coverUrl: string | null;
  /** Whether the asked track is in it; null — nothing was asked. */
  readonly contains: boolean | null;
}

export interface PlaylistDetails {
  readonly id: string;
  readonly title: string;
  readonly tracks: readonly LibraryTrack[];
}

/** There are as many playlists, or tracks in one, as there may be. */
export class PlaylistLimitReachedError extends Error {
  constructor() {
    super('The playlist limit is reached');
    this.name = 'PlaylistLimitReachedError';
  }
}

/**
 * What Music needs of the account's own playlists; provided by the `playlists` module through the composition root.
 * Rejects with MusicSignedOutError, PlaylistLimitReachedError, or anything else for "try later".
 */
export interface PlaylistLibraryPort {
  /** Last changed first; `containing` — also say which of them hold this track. */
  list(containing: TrackId | null, options?: LibraryCallOptions): Promise<readonly PlaylistSummary[]>;
  /** null — there is no such playlist. */
  open(playlistId: string, options?: LibraryCallOptions): Promise<PlaylistDetails | null>;
  create(title: string): Promise<PlaylistSummary>;
  rename(playlistId: string, title: string): Promise<void>;
  remove(playlistId: string): Promise<void>;
  setTrack(playlistId: string, trackId: TrackId, included: boolean): Promise<void>;
  /** Right before another track of the playlist; null — to the end. */
  moveTrack(playlistId: string, trackId: TrackId, before: TrackId | null): Promise<void>;
}
