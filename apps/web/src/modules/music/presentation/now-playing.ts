import { useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import type { MusicLibraryList, MusicPagePlayer, MusicTrackItem } from '@riftroom/ui';
import { currentItem, upNext } from '../domain/queue';
import { trackProgress, type Track, type TrackId } from '../domain/track';
import type { TrackList } from '../application/state/music-store';
import { useMusicModule } from './context';
import { musicLabels, playbackErrorCopy, playerCopy, playerLabels } from './copy';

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
  ...(track.attribution === undefined ? {} : { attribution: track.attribution }),
});

const silent = () => () => {};
const nothing = () => null;

/** One arrow press on the position slider, and the precision of dragging it. */
const SEEK_STEP_MS = 1_000;

/**
 * What both Music views show: the queue from the Music store, playback from the playback session
 * (read through the use cases — one source of truth each, both outside React).
 */
export function useNowPlaying() {
  const { store, useCases, playbackSessionId, player } = useMusicModule();
  const queue = useStore(store, (state) => state.queue);
  const liked = useStore(store, (state) => state.liked);
  const playback = useSyncExternalStore(useCases.subscribeToPlayback, useCases.readPlayback);
  // The real player (Stage 8); null in the demo.
  const controls = useSyncExternalStore(player?.subscribe ?? silent, player?.readControls ?? nothing);
  const current = currentItem(queue);
  // What the player has measured is more exact than the catalogue.
  const durationMs = controls?.durationMs ?? current?.track.durationMs ?? null;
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
    progress: !current ? 0 : controls ? exactProgress(playback.positionMs, durationMs) : trackProgress(current.track, playback.positionMs),
    positionLabel: formatTime(playback.positionMs),
    durationLabel: current ? formatTime(durationMs) : undefined,
    liked: current ? liked[current.track.id] === true : false,
    likedTracks,
    togglePlayback: useCases.togglePlayback,
    toggleLike: useCases.toggleLike,
    /** Why there is no sound, if the user has to know. */
    notice: controls?.phase === 'blocked' ? playerCopy.blocked : controls?.error ? playbackErrorCopy[controls.error] : undefined,
    /** The track is on its way: nothing to seek in yet. */
    loading: controls?.phase === 'loading',
    starting: controls !== null && controls.wantsPlay && (controls.phase === 'loading' || controls.phase === 'buffering'),
    hasNext: upNext(queue).length > 0,
    seekStep: durationMs === null ? 1 : Math.min(100, (SEEK_STEP_MS / durationMs) * 100),
    volume: (controls?.volume ?? 1) * 100,
  };
}

/** 0–100 without rounding: a real position moves several times a second. */
function exactProgress(positionMs: number, durationMs: number | null): number {
  return durationMs === null || durationMs <= 0 ? 0 : Math.min(100, Math.max(0, (positionMs / durationMs) * 100));
}

/** The library and the queue's controls for the Music page; undefined in the demo. */
export function usePagePlayer(music: ReturnType<typeof useNowPlaying>): MusicPagePlayer | undefined {
  const { store, player } = useMusicModule();
  const library = useStore(store, (state) => state.library);
  const liked = useStore(store, (state) => state.liked);
  if (!player || !library) return undefined;

  const listOf = (name: 'results' | 'liked', list: TrackList, empty: string): MusicLibraryList => ({
    tracks: list.tracks.map((track) => ({ ...toItem(track), liked: liked[track.id] === true })),
    busy: list.status === 'loading' || list.status === 'idle',
    hasMore: list.hasMore,
    empty,
    ...(list.status === 'error' ? { error: playerCopy.listFailed } : {}),
    onMore: () => player.loadMore(name),
    onRetry: () => player.loadMore(name),
  });

  return {
    labels: playerLabels,
    volume: music.volume,
    onVolume: (volume) => player.setVolume(volume / 100),
    seekStep: music.seekStep,
    onPlayEntry: player.playEntry,
    onRemoveEntry: player.removeEntry,
    onMoveEntry: player.moveEntry,
    onClearQueue: player.clearUpcoming,
    ...(library.signedIn ? {} : { locked: playerCopy.locked }),
    query: library.query,
    onQuery: player.setQuery,
    resultsSummary: library.results.status === 'ready' && library.query.trim() !== '' ? playerCopy.found(library.results.tracks.length, library.results.hasMore) : '',
    results: listOf('results', library.results, library.query.trim() === '' ? playerCopy.emptyCatalogue : playerCopy.nothingFound),
    liked: listOf('liked', library.liked, musicLabels.likedEmpty),
    ...(library.likeFailed ? { likeError: playerCopy.likeFailed } : {}),
    onPlayTrack: (id) => player.playTrack(id as TrackId),
    onQueueTrack: (id) => player.enqueue(id as TrackId),
    onLikeTrack: (id) => player.toggleLike(id as TrackId),
  };
}
