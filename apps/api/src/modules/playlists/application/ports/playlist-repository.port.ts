export interface StoredPlaylist {
  readonly id: string;
  readonly title: string;
}

export interface PlaylistOverview extends StoredPlaylist {
  readonly trackCount: number;
  /** null — it is empty. */
  readonly firstTrackId: string | null;
}

export interface PlaylistPlace {
  readonly trackId: string;
  readonly position: string;
}

/** Playlists of one user. Every method that names a playlist also takes its owner: nobody else's can be reached. */
export interface PlaylistRepository {
  /** Last changed first. */
  list(ownerId: string): Promise<PlaylistOverview[]>;
  /** Which of the owner's playlists hold the track. */
  containing(ownerId: string, trackId: string): Promise<Set<string>>;
  create(ownerId: string, playlist: StoredPlaylist, at: Date): Promise<void>;
  /** null — there is no such playlist of this owner. */
  find(ownerId: string, playlistId: string): Promise<StoredPlaylist | null>;
  /** The tracks in order. The caller has checked the owner (`find` or `lock`). */
  places(playlistId: string): Promise<PlaylistPlace[]>;
  /** Until the end of the unit of work nobody else changes the playlist, and it counts as changed; false — not the owner's. */
  lock(ownerId: string, playlistId: string, at: Date): Promise<boolean>;
  /** Until the end of the unit of work nobody else creates a playlist for this owner. */
  lockOwner(ownerId: string): Promise<void>;
  /** The three below only between `lock` and the end of the unit of work. */
  rename(playlistId: string, title: string): Promise<void>;
  /** Adds the track, or moves it when it is already there. */
  place(playlistId: string, place: PlaylistPlace, at: Date): Promise<void>;
  removeTrack(playlistId: string, trackId: string): Promise<void>;
  /** false — there was none. */
  remove(ownerId: string, playlistId: string): Promise<boolean>;
}

export const PLAYLIST_REPOSITORY = Symbol('PlaylistRepository');
