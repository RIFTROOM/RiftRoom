import type { MusicTrackItem, TrackRowItem } from '@riftroom/ui';
import type { QueueItem } from '../domain/queue';
import type { Track } from '../domain/track';
import type { MusicState } from '../application/state/music-store';

/** 168 000 ms → "2:48"; unknown → "–:––". */
export function formatTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '–:––';
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const toItem = ({ id, title, artists, durationMs, genre, coverUrl, attribution }: Track): MusicTrackItem => ({
  id,
  title,
  artist: artists.join(', '),
  durationLabel: formatTime(durationMs),
  ...(genre !== undefined && { genre }),
  ...(coverUrl !== undefined && { coverUrl }),
  ...(attribution !== undefined && { attribution }),
});

export const toRow = (track: Track, liked: MusicState['liked']): TrackRowItem => ({ ...toItem(track), liked: liked[track.id] === true });

export const toQueueRow = ({ id, track }: QueueItem, liked: MusicState['liked']): TrackRowItem => ({ ...toRow(track, liked), id, trackId: track.id });
