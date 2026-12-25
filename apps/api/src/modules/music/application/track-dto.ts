import { MUSIC_ROUTES, type TrackDto } from '@riftroom/contracts';
import type { ListedTrack } from './catalog.service.js';

/** The track as the API answers it, here and in the modules that ask MusicFacade. */
export function toTrackDto({ id, title, artists, album, durationMs, attribution, genre, coverVersion, hasLyrics, liked }: ListedTrack): TrackDto {
  return {
    id,
    title,
    artists: [...artists],
    album,
    durationMs,
    attribution,
    genre,
    coverUrl: coverVersion === null ? null : `${MUSIC_ROUTES.cover(id)}?v=${coverVersion}`,
    hasLyrics,
    liked,
  };
}
