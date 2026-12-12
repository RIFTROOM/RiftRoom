import type { PlaybackErrorCode } from './playback-error';

/*
 * The playback state machine (ADR-0004 §5) — pure: what the player is doing, given what the user asked for and what the
 * driver reports. The engine executes; this file decides. An event that makes no sense in a phase changes nothing (the
 * same object comes back), so a late report of the driver cannot bring back a state the user has already left.
 */
export type PlaybackPhase =
  /** Nothing is loaded. */
  | 'idle'
  /** The descriptor and the start of the media are on their way. */
  | 'loading'
  /** Loaded and silent: nobody asked to play yet. */
  | 'ready'
  /** Asked to play, no sound at the moment: starting, or waiting for data. */
  | 'buffering'
  | 'playing'
  | 'paused'
  | 'ended'
  /** The browser refused to start sound without a user gesture (autoplay policy): the user has to press play. */
  | 'blocked'
  | 'error';

export interface PlaybackMachine {
  readonly phase: PlaybackPhase;
  /** The user wants sound. Never set by anything but a user's command (or the next track of a queue they started). */
  readonly wantsPlay: boolean;
  readonly error: PlaybackErrorCode | null;
}

export type PlaybackEvent =
  // Commands
  | { readonly type: 'load'; readonly autoplay: boolean }
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'seek' }
  | { readonly type: 'unload' }
  // Reports of the driver
  | { readonly type: 'loaded' }
  | { readonly type: 'started' }
  | { readonly type: 'waiting' }
  | { readonly type: 'stopped' }
  | { readonly type: 'ended' }
  | { readonly type: 'blocked' }
  | { readonly type: 'failed'; readonly error: PlaybackErrorCode };

export const IDLE: PlaybackMachine = Object.freeze({ phase: 'idle', wantsPlay: false, error: null });

const at = (phase: PlaybackPhase, wantsPlay: boolean): PlaybackMachine => ({ phase, wantsPlay, error: null });

export function transition(state: PlaybackMachine, event: PlaybackEvent): PlaybackMachine {
  const { phase, wantsPlay } = state;
  switch (event.type) {
    case 'load':
      return at('loading', event.autoplay);
    case 'unload':
      return IDLE;
    case 'loaded':
      return phase === 'loading' ? at('ready', wantsPlay) : state;

    case 'play':
      if (phase === 'loading') return wantsPlay ? state : at('loading', true);
      return phase === 'ready' || phase === 'paused' || phase === 'ended' || phase === 'blocked' ? at('buffering', true) : state;
    case 'pause':
      if (phase === 'loading') return wantsPlay ? at('loading', false) : state;
      return phase === 'playing' || phase === 'buffering' || phase === 'blocked' ? at('paused', false) : state;
    case 'seek':
      // Back from the end: there is something to play again.
      return phase === 'ended' ? at('paused', false) : state;

    case 'started':
      // Also from `paused`: the media keys of the keyboard or the headphones drive the element directly.
      return phase === 'buffering' || phase === 'paused' || phase === 'ready' || phase === 'ended' || phase === 'blocked' ? at('playing', true) : state;
    case 'waiting':
      return phase === 'playing' ? at('buffering', true) : state;
    case 'stopped':
      // Stopped from outside (media keys, unplugged headphones, another application): it stays paused until asked.
      return phase === 'playing' || phase === 'buffering' ? at('paused', false) : state;
    case 'ended':
      return phase === 'playing' || phase === 'buffering' || phase === 'paused' ? at('ended', false) : state;
    case 'blocked':
      return phase === 'buffering' || phase === 'playing' ? at('blocked', false) : state;
    case 'failed':
      return phase === 'idle' ? state : { phase: 'error', wantsPlay: false, error: event.error };
  }
}
