import type { Track, TrackSource } from '../../domain/track.js';
import type { ProviderTrack } from './music-provider.port.js';

/** The provider-neutral catalogue (music.tracks, music.track_sources). */
export interface TrackRepository {
  /**
   * Stores the provider's tracks and returns them as catalogue tracks in the given order. Idempotent by
   * (provider, external id): a known track keeps its id, changed metadata is updated. Concurrent calls with the same
   * new track end with one row.
   */
  upsertFromProvider(provider: string, tracks: readonly ProviderTrack[]): Promise<Track[]>;
  /** Where each of these tracks comes from; unknown ids are left out. */
  findSources(trackIds: readonly string[]): Promise<TrackSource[]>;
}

export const TRACK_REPOSITORY = Symbol('TrackRepository');
