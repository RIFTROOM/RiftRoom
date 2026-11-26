import { describe, expect, it } from 'vitest';
import { createFakePlaybackEngine, fakePlaybackEngineLifecycle } from './fake-playback-engine';

describe('FakePlaybackEngine (test stand-in, no audio)', () => {
  it('has a stable identity, counts creation, subscriptions and disposal', () => {
    const created = fakePlaybackEngineLifecycle.created;
    const disposed = fakePlaybackEngineLifecycle.disposed;
    const engine = createFakePlaybackEngine();
    expect(fakePlaybackEngineLifecycle.created - created).toBe(1);
    const other = createFakePlaybackEngine();
    expect(other.id).not.toBe(engine.id);

    let notified = 0;
    const unsubscribe = engine.subscribe(() => (notified += 1));
    expect(engine.subscriberCount).toBe(1);
    engine.togglePlaying();
    engine.toggleLiked();
    expect(engine.getState()).toMatchObject({ isPlaying: true, liked: true });
    expect(notified).toBe(2);
    unsubscribe();
    expect(engine.subscriberCount).toBe(0);

    engine.dispose();
    engine.dispose();
    expect(engine.disposed).toBe(true);
    expect(fakePlaybackEngineLifecycle.disposed - disposed).toBe(1);
    engine.togglePlaying();
    expect(engine.getState().isPlaying).toBe(true); // a disposed engine ignores commands
    other.dispose();
  });
});
