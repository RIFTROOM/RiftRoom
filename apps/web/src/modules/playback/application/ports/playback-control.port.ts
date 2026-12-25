import type { LocalQueue } from '../../domain/local-queue';
import type { PlaybackErrorCode } from '../../domain/playback-error';
import type { PlaybackPhase } from '../../domain/playback-machine';

export interface PlaybackControlState {
  readonly phase: PlaybackPhase;
  /** Playing, or about to: what the play / pause button shows. */
  readonly wantsPlay: boolean;
  readonly error: PlaybackErrorCode | null;
  readonly positionMs: number;
  /** As measured by the player; null until the track is loaded. */
  readonly durationMs: number | null;
  /** 0…1. */
  readonly volume: number;
  readonly queue: LocalQueue;
  /** Upcoming tracks come in a random order; lists played later are shuffled too. */
  readonly shuffled: boolean;
  /** The current track starts again when it ends. */
  readonly repeatOne: boolean;
}

export interface QueueStart {
  /** The entry to begin with; default — the first. */
  readonly index?: number;
  /** Starts the sound (a user's press); otherwise the track is only shown. */
  readonly autoplay: boolean;
  readonly positionMs?: number;
}

/**
 * PlaybackControlPort — the only thing the interface of any module may drive playback with (ADR-0004 §5). It goes to the
 * active controller: today always the listener's own queue (LocalController); in a room (Stage 12) the same call becomes
 * a command of the room. No placement, widget or route is part of it.
 */
export interface PlaybackControlPort {
  /** Identity of the engine behind it: the same for the whole life of the tab. */
  readonly engineId: string;
  /** The same object until something changes (useSyncExternalStore). */
  getState(): PlaybackControlState;
  subscribe(listener: () => void): () => void;

  /** Plays; already playing — nothing happens. After an error: loads again and goes on from the same position. */
  play(): void;
  pause(): void;
  toggle(): void;
  next(): void;
  /** The start of this track, or the previous one when it has only just begun. */
  previous(): void;
  seek(positionMs: number): void;
  setVolume(volume: number): void;

  /** Plays the track now, right after the current entry; the rest of the queue stays. The current track just goes on. */
  playNow(trackId: string): void;
  /** The list instead of the queue. When it begins with the track that is already current, that track just goes on. */
  setQueue(trackIds: readonly string[], start: QueueStart): void;
  /** Plays an entry of the queue. */
  jumpTo(entryId: string): void;
  /** Adds to the end. Never starts sound. */
  enqueue(trackId: string): void;
  /** Adds right after the current entry. Never starts sound. */
  enqueueNext(trackId: string): void;
  setShuffled(shuffled: boolean): void;
  setRepeatOne(repeatOne: boolean): void;
  removeFromQueue(entryId: string): void;
  moveInQueue(entryId: string, step: 1 | -1): void;
  clearUpcoming(): void;
  /** Silence and an empty queue (the account signed out). */
  stop(): void;
}
