import type { PlaybackDescriptor } from '@riftroom/contracts';
import type { PlaybackErrorCode } from '../../domain/playback-error';

/**
 * What a driver reports. `started` — sound is coming out; `waiting` — it stopped for lack of data; `stopped` — paused
 * (by us or from outside); `position` — the position moved.
 */
export type DriverEvent =
  | { readonly type: 'started' }
  | { readonly type: 'waiting' }
  | { readonly type: 'stopped' }
  | { readonly type: 'ended' }
  | { readonly type: 'blocked' }
  | { readonly type: 'position' }
  | { readonly type: 'failed'; readonly error: PlaybackErrorCode };

/**
 * PlaybackDriver — how ONE provider makes sound in the browser (ADR-0004 §4). Owned by the engine; nothing else calls it.
 * It reports only about the media it was last given: nothing of an earlier one after `load` or `unload`.
 */
export interface PlaybackDriver {
  /** Called synchronously inside a user's click, before anything asynchronous: browsers tie sound to that moment. */
  prime(): void;
  /** Resolves when the media can be played and its duration is known; rejects with PlaybackError. Never starts sound. */
  load(media: PlaybackDescriptor['media'], options: { readonly positionMs: number }): Promise<void>;
  /** Asks for sound; the outcome is an event: `started`, `blocked` or `failed`. */
  play(): void;
  pause(): void;
  seek(positionMs: number): void;
  /** null — the provider does not tell. */
  positionMs(): number | null;
  durationMs(): number | null;
  /** 0…1. */
  setVolume(volume: number): void;
  /** Lets the media go: silence, no more requests, no more reports. */
  unload(): void;
  subscribe(listener: (event: DriverEvent) => void): () => void;
  /** Unloads and removes whatever the driver created. Idempotent. */
  dispose(): void;
}

/** Drivers by provider id (`PlaybackDescriptor.provider`); each is created once, when it is first needed. */
export type DriverFactories = Readonly<Record<string, () => PlaybackDriver>>;
