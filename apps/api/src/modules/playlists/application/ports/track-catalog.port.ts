import type { TrackDto } from '@riftroom/contracts';

/** What playlists ask of the catalogue. */
export interface TrackCatalog {
  /** These tracks in this order, as the user sees them; unavailable ones are left out. */
  getTracks(userId: string, trackIds: readonly string[]): Promise<TrackDto[]>;
}

export const TRACK_CATALOG = Symbol('TrackCatalog');
