import { describe, expect, it, vi } from 'vitest';
import { createPlaybackEngine, SecondPlaybackEngineError } from '../application/playback-engine';
import { createFakeDriver, createFakeResolver, flush } from './fake-driver';

function setup() {
  const fake = createFakeDriver();
  const { resolver, errors, asked } = createFakeResolver();
  const create = vi.fn(() => fake.driver);
  const engine = createPlaybackEngine({ drivers: { fake: create }, resolver });
  const playing = async (trackId = 'a') => {
    engine.load(trackId, { autoplay: true });
    await flush();
    await fake.loaded();
    fake.emit('started');
    fake.take();
  };
  return { engine, fake, errors, asked, create, playing, state: engine.getState };
}

describe('PlaybackEngine', () => {
  it('creates nothing until something is loaded', () => {
    const { engine, create, state } = setup();
    expect(create).not.toHaveBeenCalled();
    expect(state()).toMatchObject({ phase: 'idle', trackId: null });
    engine.play();
    engine.pause();
    engine.seek(10);
    expect(create).not.toHaveBeenCalled();
  });

  it('load with autoplay: resolve → load → exactly one play → playing', async () => {
    const { engine, fake, state } = setup();
    engine.load('a', { autoplay: true });
    expect(state()).toMatchObject({ phase: 'loading', wantsPlay: true, trackId: 'a', durationMs: null });
    expect(fake.calls).toContain('prime'); // synchronously, inside the click
    await flush();
    await fake.loaded();
    expect(fake.take()).toEqual(['load /audio/a 0', 'play']);
    expect(state()).toMatchObject({ phase: 'buffering', durationMs: 60_000 });
    fake.emit('started');
    expect(state().phase).toBe('playing');
  });

  it('load without autoplay never starts sound', async () => {
    const { engine, fake, state } = setup();
    engine.load('a', { autoplay: false });
    await flush();
    await fake.loaded();
    expect(state()).toMatchObject({ phase: 'ready', wantsPlay: false });
    expect(fake.take()).toEqual(['load /audio/a 0']);
  });

  it('play while it already plays does nothing; pause and play resume without a load', async () => {
    const { engine, fake, playing, state } = setup();
    await playing();
    engine.play();
    expect(fake.take()).toEqual([]);
    fake.at(12_000);
    engine.pause();
    expect(state()).toMatchObject({ phase: 'paused', wantsPlay: false, positionMs: 12_000 });
    engine.play();
    expect(fake.take()).toEqual(['pause', 'play']);
  });

  it('pause during the load: it ends loaded and silent', async () => {
    const { engine, fake, state } = setup();
    engine.load('a', { autoplay: true });
    engine.pause();
    await flush();
    await fake.loaded();
    expect(fake.take()).toEqual(['load /audio/a 0']);
    expect(state().phase).toBe('ready');
  });

  it('a newer load wins, whatever the older one still answers', async () => {
    const { engine, fake, state } = setup();
    engine.load('a', { autoplay: true });
    engine.load('b', { autoplay: true });
    await flush();
    await fake.loaded();
    expect(state().trackId).toBe('b');
    expect(fake.take()).toEqual(['load /audio/b 0', 'play']);
  });

  it('a report of the previous track during a load is ignored', async () => {
    const { engine, fake, playing, state } = setup();
    await playing();
    engine.load('b', { autoplay: true });
    for (const late of ['stopped', 'ended', 'waiting', 'started'] as const) fake.emit(late);
    fake.at(55_000);
    expect(state()).toMatchObject({ phase: 'loading', trackId: 'b', positionMs: 0 });
  });

  it('seek is clamped to the track; from the end it makes the track playable again', async () => {
    const { engine, fake, playing, state } = setup();
    await playing();
    engine.seek(20_000);
    engine.seek(-5);
    engine.seek(999_999);
    engine.seek(Number.NaN);
    expect(fake.take()).toEqual(['seek 20000', 'seek 0', 'seek 60000']);
    fake.emit('ended');
    expect(state().phase).toBe('ended');
    engine.seek(1_000);
    expect(state()).toMatchObject({ phase: 'paused', positionMs: 1_000 });
  });

  it('the end is announced once, and only a real end', async () => {
    const { engine, fake, playing } = setup();
    const ended = vi.fn();
    engine.onEnded(ended);
    await playing();
    fake.emit('stopped');
    expect(ended).not.toHaveBeenCalled();
    fake.emit('ended');
    fake.emit('ended');
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('autoplay refused: blocked, no second attempt by itself; the next press plays at once, without a load', async () => {
    const { engine, fake, state } = setup();
    engine.load('a', { autoplay: true });
    await flush();
    await fake.loaded();
    fake.take();
    fake.emit('blocked');
    await flush();
    expect(state()).toMatchObject({ phase: 'blocked', wantsPlay: false });
    expect(fake.take()).toEqual([]);
    engine.play();
    expect(fake.take()).toEqual(['play']); // synchronously: the click is what the browser wants to see
    fake.emit('started');
    expect(state().phase).toBe('playing');
  });

  it('a failure keeps the position; play loads again from there', async () => {
    const { engine, fake, playing, state } = setup();
    await playing();
    fake.at(31_000);
    fake.emit({ type: 'failed', error: 'network' });
    await flush();
    expect(state()).toMatchObject({ phase: 'error', error: 'network', positionMs: 31_000, wantsPlay: false });
    expect(fake.take()).toEqual([]); // no hidden retry
    engine.play();
    await flush();
    await fake.loaded();
    expect(fake.take()).toEqual(['unload', 'load /audio/a 31000', 'play']);
  });

  it('a seek after a failure moves the place to go on from', async () => {
    const { engine, fake, playing } = setup();
    await playing();
    fake.emit({ type: 'failed', error: 'network' });
    engine.seek(5_000);
    engine.play();
    await flush();
    expect(fake.take()).toEqual(['unload', 'load /audio/a 5000']);
  });

  it('asks the API what "could not load" means: signed out, withdrawn', async () => {
    const { engine, fake, errors, state } = setup();
    for (const [driverCode, apiCode] of [['unsupported', 'unavailable'], ['network', 'signed-out']] as const) {
      engine.load('a', { autoplay: true });
      await flush();
      errors.set('a', apiCode);
      if (driverCode === 'unsupported') await fake.loadFails(driverCode);
      else {
        await fake.loaded();
        fake.emit({ type: 'failed', error: driverCode });
      }
      await flush();
      expect(state()).toMatchObject({ phase: 'error', error: apiCode });
      errors.clear();
    }
  });

  it('the resolver refuses, or no driver knows the provider', async () => {
    const { engine, fake, errors, asked, state } = setup();
    errors.set('gone', 'unavailable');
    engine.load('gone', { autoplay: true });
    await flush();
    expect(state()).toMatchObject({ phase: 'error', error: 'unavailable' });
    expect(asked).toEqual(['gone']);
    expect(fake.take()).toEqual([]);

    const { resolver } = createFakeResolver();
    const other = createPlaybackEngine({ drivers: {}, resolver });
    other.load('a', { autoplay: true });
    await flush();
    expect(other.getState()).toMatchObject({ phase: 'error', error: 'unsupported' });
  });

  it('a sound stopped from outside stays stopped; started from outside (media keys) it shows as playing', async () => {
    const { fake, playing, state } = setup();
    await playing();
    fake.emit('stopped');
    expect(state()).toMatchObject({ phase: 'paused', wantsPlay: false });
    fake.emit('started');
    expect(state()).toMatchObject({ phase: 'playing', wantsPlay: true });
  });

  it('volume is clamped and survives the next track', async () => {
    const { engine, fake, playing, state } = setup();
    engine.setVolume(0.3);
    engine.setVolume(7);
    engine.setVolume(0.4);
    engine.setVolume(Number.NaN);
    expect(state().volume).toBe(0.4);
    await playing();
    engine.load('b', { autoplay: false });
    await flush();
    expect(fake.calls.filter((call) => call.startsWith('volume')).at(-1)).toBe('volume 0.4');
  });

  it('unload is silence; dispose releases the driver, twice is once', async () => {
    const { engine, fake, playing, state } = setup();
    await playing();
    engine.unload();
    expect(state()).toMatchObject({ phase: 'idle', trackId: null, positionMs: 0 });
    expect(fake.take()).toEqual(['unload']);
    engine.dispose();
    engine.dispose();
    expect(fake.take()).toEqual(['dispose']);
    expect(fake.listeners.size).toBe(0);
    engine.load('b', { autoplay: true });
    await flush();
    expect(fake.take()).toEqual([]);
  });

  it('the guard refuses a second live engine in the tab', () => {
    const { resolver } = createFakeResolver();
    const options = { drivers: {}, resolver, singleton: true };
    const first = createPlaybackEngine(options);
    expect(() => createPlaybackEngine(options)).toThrow(SecondPlaybackEngineError);
    first.dispose();
    createPlaybackEngine(options).dispose();
  });
});
