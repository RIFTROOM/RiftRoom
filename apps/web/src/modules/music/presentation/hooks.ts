import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import type { CurrentTrack } from '@riftroom/ui';
import type { PlaybackControlState, SoundState } from '../../playback';
import { currentItem } from '../domain/queue';
import type { TrackId } from '../domain/track';
import type { MusicState } from '../application/state/music-store';
import { useMusicModule } from './context';
import { playbackErrorCopy, playerCopy } from './copy';
import { formatTime, toItem } from './items';

export function useMusic<T>(select: (state: MusicState) => T): T {
  return useStore(useMusicModule().store, select);
}

/**
 * One value of the player. The position changes several times a second: a component re-renders only when what it asked for
 * is another value, so `select` must give a primitive or a part of the state as it is.
 */
export function usePlayer<T>(select: (state: PlaybackControlState) => T): T {
  const { player } = useMusicModule();
  return useSyncExternalStore(player.subscribe, () => select(player.getState()));
}

export function useSound(): SoundState {
  const { sound } = useMusicModule();
  return useSyncExternalStore(sound.subscribe, sound.getState);
}

export const useIsPlaying = () => usePlayer((state) => state.wantsPlay);

/** The track of the player in a list of tracks. */
export function useCurrentTrack(): CurrentTrack | null {
  const id = useMusic((state) => currentItem(state.queue)?.track.id ?? null);
  const isPlaying = useIsPlaying();
  return useMemo(() => (id === null ? null : { id, isPlaying }), [id, isPlaying]);
}

/** Why there is no sound, if the listener has to know. */
export const usePlayerNotice = (): string | undefined =>
  usePlayer(({ phase, error }) => (phase === 'blocked' ? playerCopy.blocked : error ? playbackErrorCopy[error] : undefined));

/** One arrow press on the position slider, and the precision of dragging it. */
const SEEK_STEP_MS = 1_000;

/** Where the player is in its track — for the few components that show it. */
export function usePosition() {
  const { useCases } = useMusicModule();
  const catalogued = useMusic((state) => currentItem(state.queue)?.track.durationMs ?? null);
  const positionMs = usePlayer((state) => state.positionMs);
  const measured = usePlayer((state) => state.durationMs);
  const ready = usePlayer(({ phase, queue }) => queue.items.length > 0 && phase !== 'loading');
  // What the player has measured is more exact than the catalogue.
  const durationMs = measured ?? catalogued;
  const seek = useCallback((progress: number) => durationMs !== null && useCases.seek((progress / 100) * durationMs), [useCases, durationMs]);
  return {
    progress: durationMs === null || durationMs <= 0 ? 0 : Math.min(100, Math.max(0, (positionMs / durationMs) * 100)),
    positionLabel: formatTime(positionMs),
    durationLabel: formatTime(durationMs),
    step: durationMs === null ? 1 : Math.min(100, (SEEK_STEP_MS / durationMs) * 100),
    seek: ready && durationMs !== null ? seek : undefined,
  };
}

/** What the small views outside the Music page show: Now Playing in the context panel and the mini player. */
export function useNowPlaying() {
  const { useCases, player } = useMusicModule();
  const track = useMusic((state) => currentItem(state.queue)?.track ?? null);
  const liked = useMusic((state) => track !== null && state.liked[track.id] === true);
  const { progress, positionLabel, durationLabel } = usePosition();
  return {
    engineId: player.engineId,
    track: useMemo(() => track && toItem(track), [track]),
    isPlaying: useIsPlaying(),
    progress,
    positionLabel,
    durationLabel: track ? durationLabel : undefined,
    liked,
    onPlayPause: useCases.togglePlay,
    onToggleLike: () => track && useCases.toggleLike(track.id),
    notice: usePlayerNotice(),
  };
}

/** The interface gives ids back as plain texts. */
export const asTrackId = (id: string) => id as TrackId;
