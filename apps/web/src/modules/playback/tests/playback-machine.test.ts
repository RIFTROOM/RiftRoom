import { describe, expect, it } from 'vitest';
import { IDLE, transition, type PlaybackEvent, type PlaybackMachine, type PlaybackPhase } from '../domain/playback-machine';

const run = (...events: PlaybackEvent[]) => events.reduce<PlaybackMachine>(transition, IDLE);
const load = (autoplay = true): PlaybackEvent => ({ type: 'load', autoplay });
const failed: PlaybackEvent = { type: 'failed', error: 'network' };
const event = (type: Exclude<PlaybackEvent['type'], 'load' | 'failed'>): PlaybackEvent => ({ type });

/** One way into every phase. */
const PHASES: Record<PlaybackPhase, PlaybackMachine> = {
  idle: IDLE,
  loading: run(load()),
  ready: run(load(false), event('loaded')),
  buffering: run(load(), event('loaded'), event('play')),
  playing: run(load(), event('loaded'), event('play'), event('started')),
  paused: run(load(), event('loaded'), event('play'), event('started'), event('pause')),
  ended: run(load(), event('loaded'), event('play'), event('started'), event('ended')),
  blocked: run(load(), event('loaded'), event('play'), event('blocked')),
  error: run(load(), failed),
};

describe('playback state machine', () => {
  it('every helper state is the phase it claims', () => {
    for (const [phase, state] of Object.entries(PHASES)) expect(state.phase).toBe(phase);
  });

  // Phase → event → next phase. Everything not listed changes nothing.
  const TABLE: Partial<Record<PlaybackPhase, Partial<Record<PlaybackEvent['type'], PlaybackPhase>>>> = {
    idle: { load: 'loading' },
    loading: { load: 'loading', loaded: 'ready', pause: 'loading', failed: 'error', unload: 'idle' },
    ready: { load: 'loading', play: 'buffering', started: 'playing', failed: 'error', unload: 'idle' },
    buffering: { load: 'loading', started: 'playing', pause: 'paused', stopped: 'paused', ended: 'ended', blocked: 'blocked', failed: 'error', unload: 'idle' },
    playing: { load: 'loading', waiting: 'buffering', pause: 'paused', stopped: 'paused', ended: 'ended', blocked: 'blocked', failed: 'error', unload: 'idle' },
    paused: { load: 'loading', play: 'buffering', started: 'playing', ended: 'ended', failed: 'error', unload: 'idle' },
    ended: { load: 'loading', play: 'buffering', started: 'playing', seek: 'paused', failed: 'error', unload: 'idle' },
    blocked: { load: 'loading', play: 'buffering', started: 'playing', pause: 'paused', failed: 'error', unload: 'idle' },
    error: { load: 'loading', failed: 'error', unload: 'idle' },
  };
  const EVENTS: PlaybackEvent[] = [
    load(),
    failed,
    ...(['play', 'pause', 'seek', 'unload', 'loaded', 'started', 'waiting', 'stopped', 'ended', 'blocked'] as const).map(event),
  ];
  for (const [phase, state] of Object.entries(PHASES) as [PlaybackPhase, PlaybackMachine][]) {
    it(`${phase}: only the listed events change it`, () => {
      for (const one of EVENTS) {
        const next = transition(state, one);
        const expected = TABLE[phase]?.[one.type];
        if (expected) expect([one.type, next.phase]).toEqual([one.type, expected]);
        else if (one.type !== 'unload') expect([one.type, next]).toEqual([one.type, state]);
      }
    });
  }

  it('nothing but a command makes it want sound', () => {
    for (const phase of ['ready', 'ended', 'blocked', 'error', 'idle'] as const) expect(PHASES[phase].wantsPlay).toBe(false);
    for (const report of ['loaded', 'waiting', 'stopped', 'ended', 'blocked'] as const) {
      expect(transition(PHASES.paused, event(report)).wantsPlay).toBe(false);
    }
  });

  it('play or pause during a load changes the wish, not the load', () => {
    expect(run(load(false), event('play'))).toMatchObject({ phase: 'loading', wantsPlay: true });
    expect(run(load(true), event('pause'))).toMatchObject({ phase: 'loading', wantsPlay: false });
    expect(run(load(true), event('pause'), event('loaded'))).toMatchObject({ phase: 'ready', wantsPlay: false });
  });

  it('an error is kept until something is loaded again', () => {
    expect(PHASES.error.error).toBe('network');
    expect(transition(PHASES.error, load()).error).toBeNull();
  });
});
