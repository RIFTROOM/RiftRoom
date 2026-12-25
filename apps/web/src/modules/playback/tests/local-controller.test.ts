import { describe, expect, it, vi } from 'vitest';
import { createPlaybackModule } from '../playback.module';
import { createFakeDriver, createFakeResolver, flush } from './fake-driver';

function setup() {
  const fake = createFakeDriver();
  const { resolver, errors } = createFakeResolver();
  const module = createPlaybackModule({ resolver, drivers: { fake: () => fake.driver } });
  const { controls } = module;
  const ready = async () => {
    await flush();
    await fake.loaded();
    if (controls.getState().wantsPlay) fake.emit('started');
  };
  const queue = () => {
    const { items, currentIndex } = controls.getState().queue;
    return items.map(({ trackId }, index) => (index === currentIndex ? `[${trackId}]` : trackId)).join(' ');
  };
  const entry = (trackId: string) => controls.getState().queue.items.find((item) => item.trackId === trackId)!.id;
  return { ...module, fake, errors, ready, queue, entry, state: () => controls.getState() };
}

describe('LocalController (PlaybackControlPort)', () => {
  it('adding to an empty queue shows the track, without a sound', async () => {
    const { controls, fake, ready, queue, state } = setup();
    controls.enqueue('a');
    controls.enqueue('b');
    await ready();
    expect(queue()).toBe('[a] b');
    expect(state().phase).toBe('ready');
    expect(fake.take()).not.toContain('play');
  });

  it('"play now" goes after the current track; the same track just goes on', async () => {
    const { controls, fake, ready, queue } = setup();
    controls.playNow('a');
    await ready();
    controls.enqueue('b');
    fake.take();
    controls.playNow('a');
    expect(fake.take()).toEqual([]);
    controls.playNow('c');
    await ready();
    expect(queue()).toBe('a [c] b');
  });

  it('a list replaces the queue and starts at the chosen track; silent when it is only put in place', async () => {
    const { controls, fake, ready, queue, state } = setup();
    controls.setQueue(['a', 'b', 'c'], { index: 1, autoplay: false, positionMs: 20_000 });
    await ready();
    expect(queue()).toBe('a [b] c');
    expect(state()).toMatchObject({ phase: 'ready', wantsPlay: false, positionMs: 20_000 });
    expect(fake.take()).not.toContain('play');
    controls.setQueue(['x', 'y'], { autoplay: true });
    await ready();
    expect(queue()).toBe('[x] y');
    expect(state().phase).toBe('playing');
  });

  it('the track that plays goes on when it is started from another list', async () => {
    const { controls, fake, ready, queue, state } = setup();
    controls.playNow('b');
    await ready();
    fake.at(9_000);
    fake.take();
    controls.setQueue(['a', 'b', 'c'], { index: 1, autoplay: true });
    await flush();
    expect(queue()).toBe('a [b] c');
    expect(fake.take()).toEqual([]);
    expect(state()).toMatchObject({ phase: 'playing', positionMs: 9_000 });
  });

  it('"play next" goes before the rest and never starts sound', async () => {
    const { controls, fake, ready, queue } = setup();
    controls.setQueue(['a', 'b'], { autoplay: false });
    await ready();
    controls.enqueueNext('x');
    expect(queue()).toBe('[a] x b');
    expect(fake.take()).not.toContain('play');
  });

  it('shuffle keeps what plays, also for lists started later, and can be undone', async () => {
    const { controls, fake, ready, queue, state } = setup();
    const tracks = [...'abcdefghij'];
    controls.setQueue(tracks, { index: 2, autoplay: true });
    await ready();
    fake.take();
    controls.setShuffled(true);
    expect(state().shuffled).toBe(true);
    expect(queue().startsWith('a b [c] ')).toBe(true);
    controls.setShuffled(false);
    expect(queue()).toBe('a b [c] d e f g h i j');
    expect(fake.take()).toEqual([]);
    controls.setShuffled(true);
    controls.setQueue(tracks, { index: 4, autoplay: true });
    expect(queue().startsWith('[e] ')).toBe(true);
    controls.setShuffled(false);
    expect(queue()).toBe('a b c d [e] f g h i j');
  });

  it('repeat starts the same track again; "next" still goes on', async () => {
    const { controls, fake, ready, queue, state } = setup();
    controls.setQueue(['a', 'b'], { autoplay: true });
    await ready();
    controls.setRepeatOne(true);
    fake.at(60_000);
    fake.take();
    fake.emit('ended');
    expect(fake.take()).toEqual(['seek 0', 'play']);
    fake.emit('started');
    expect(queue()).toBe('[a] b');
    expect(state()).toMatchObject({ phase: 'playing', repeatOne: true });
    controls.next();
    expect(queue()).toBe('a [b]');
  });

  it('the end of a track plays the next one; the end of the last one leaves silence', async () => {
    const { controls, fake, ready, queue, state } = setup();
    controls.playNow('a');
    controls.enqueue('b');
    await ready();
    fake.emit('ended');
    await ready();
    expect(queue()).toBe('a [b]');
    expect(state().phase).toBe('playing');
    fake.take();
    fake.emit('ended');
    await flush();
    expect(state().phase).toBe('ended');
    expect(fake.take()).toEqual([]);
    controls.toggle();
    expect(fake.take()).toEqual(['play']); // the last track again
  });

  it('a track that fails is not skipped: the user decides', async () => {
    const { controls, fake, errors, ready, queue, state } = setup();
    errors.set('a', 'unavailable');
    controls.playNow('a');
    controls.enqueue('b');
    await flush();
    expect(state()).toMatchObject({ phase: 'error', error: 'unavailable' });
    expect(queue()).toBe('[a] b');
    controls.next();
    await ready();
    expect(queue()).toBe('a [b]');
    expect(state().phase).toBe('playing');
    expect(fake.take()).toContain('play');
  });

  it('previous: the start of the track, or the track before within the first seconds', async () => {
    const { controls, fake, ready, queue } = setup();
    controls.playNow('a');
    await ready();
    controls.playNow('b');
    await ready();
    fake.at(10_000);
    fake.take();
    controls.previous();
    expect(fake.take()).toEqual(['seek 0']);
    fake.at(1_000);
    controls.previous();
    await ready();
    expect(queue()).toBe('[a] b');
    fake.take();
    controls.previous();
    expect(fake.take()).toEqual(['seek 0']);
  });

  it('editing what comes next never touches what plays', async () => {
    const { controls, fake, ready, queue, entry } = setup();
    controls.playNow('a');
    for (const track of ['b', 'c', 'd']) controls.enqueue(track);
    await ready();
    fake.take();
    controls.moveInQueue(entry('d'), -1);
    expect(queue()).toBe('[a] b d c');
    controls.removeFromQueue(entry('b'));
    expect(queue()).toBe('[a] d c');
    controls.clearUpcoming();
    expect(queue()).toBe('[a]');
    expect(fake.take()).toEqual([]);
  });

  it('removing the current track goes on with the next one — in sound only if there was sound', async () => {
    const { controls, fake, ready, queue, entry, state } = setup();
    controls.playNow('a');
    controls.enqueue('b');
    controls.enqueue('c');
    await ready();
    controls.removeFromQueue(entry('a'));
    await ready();
    expect(queue()).toBe('[b] c');
    expect(state().phase).toBe('playing');
    controls.pause();
    fake.take();
    controls.removeFromQueue(entry('b'));
    await ready();
    expect(fake.take()).not.toContain('play');
    controls.removeFromQueue(entry('c'));
    expect(state()).toMatchObject({ phase: 'idle', queue: { items: [], currentIndex: null } });
  });

  it('jumpTo plays an entry; stop is silence and an empty queue', async () => {
    const { controls, fake, ready, queue, entry, state } = setup();
    controls.playNow('a');
    controls.enqueue('b');
    controls.enqueue('c');
    await ready();
    controls.jumpTo(entry('c'));
    await ready();
    expect(queue()).toBe('a b [c]');
    controls.stop();
    expect(state()).toMatchObject({ phase: 'idle', wantsPlay: false });
    expect(queue()).toBe('');
    expect(fake.take().at(-1)).toBe('unload');
  });

  it('the state is one object until something changes, and listeners hear of every change', async () => {
    const { controls, fake, ready, dispose } = setup();
    expect(controls.getState()).toBe(controls.getState());
    const listener = vi.fn();
    const off = controls.subscribe(listener);
    controls.playNow('a');
    await ready();
    const before = controls.getState();
    fake.at(2_000);
    expect(controls.getState()).not.toBe(before);
    expect(controls.getState().positionMs).toBe(2_000);
    const heard = listener.mock.calls.length;
    off();
    fake.at(3_000);
    expect(listener).toHaveBeenCalledTimes(heard);
    dispose();
    expect(fake.listeners.size).toBe(0);
  });
});
