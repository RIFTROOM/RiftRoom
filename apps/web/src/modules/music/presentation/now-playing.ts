import { useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import type { MusicTrackItem } from '@riftroom/ui';
import { currentItem, upNext } from '../domain/queue';
import { trackProgress, type Track } from '../domain/track';
import { useMusicModule } from './context';

/** 168 000 ms → "2:48"; unknown → "–:––". */
export function formatTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '–:––';
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const toItem = (track: Track): MusicTrackItem => ({
  id: track.id,
  title: track.title,
  artist: track.artists.join(', '),
  durationLabel: formatTime(track.durationMs),
});

/**
 * What both Music views show: the queue from the Music store, playback from the playback session
 * (read through the use cases — one source of truth each, both outside React).
 */
export function useNowPlaying() {
  const { store, useCases, playbackSessionId } = useMusicModule();
  const queue = useStore(store, (state) => state.queue);
  const liked = useStore(store, (state) => state.liked);
  const playback = useSyncExternalStore(useCases.subscribeToPlayback, useCases.readPlayback);
  const current = currentItem(queue);
  // The library's first shelf: liked tracks among those the app knows of (the queue), each once.
  const likedTracks = queue.items
    .map((item) => item.track)
    .filter((track, index, all) => liked[track.id] === true && all.findIndex((other) => other.id === track.id) === index)
    .map(toItem);
  return {
    playbackSessionId,
    track: current ? toItem(current.track) : null,
    queue: upNext(queue).map((item) => ({ ...toItem(item.track), id: item.id })),
    isPlaying: playback.status === 'playing',
    progress: current ? trackProgress(current.track, playback.positionMs) : 0,
    positionLabel: formatTime(playback.positionMs),
    durationLabel: current ? formatTime(current.track.durationMs) : undefined,
    liked: current ? liked[current.track.id] === true : false,
    likedTracks,
    togglePlayback: useCases.togglePlayback,
    toggleLike: useCases.toggleLike,
  };
}
