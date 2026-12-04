import { describe, expect, it, vi } from 'vitest';
import { createFakePlaybackEngine, fakePlaybackEngineLifecycle } from '../infrastructure/demo';
import { describePlaybackSessionContract } from './playback-session.contract';

describePlaybackSessionContract('FakePlaybackEngine (demo, no audio)', () => createFakePlaybackEngine());

describe('FakePlaybackEngine lifecycle', () => {
  it('starts paused at 2:48 of the demo track; every engine has its own identity', () => {
    const engine = createFakePlaybackEngine();
    const other = createFakePlaybackEngine();
    expect(engine.getState()).toEqual({ status: 'paused', positionMs: 168_000 });
    expect(other.id).not.toBe(engine.id);
    engine.dispose();
    other.dispose();
  });

  it('counts creation, listeners and disposal; dispose is idempotent and releases every listener', () => {
    const created = fakePlaybackEngineLifecycle.created;
    const disposed = fakePlaybackEngineLifecycle.disposed;
    const engine = createFakePlaybackEngine();
    expect(fakePlaybackEngineLifecycle.created - created).toBe(1);

    const listener = vi.fn();
    const unsubscribe = engine.subscribe(listener);
    engine.subscribe(vi.fn());
    expect(engine.subscriberCount).toBe(2);
    unsubscribe();
    expect(engine.subscriberCount).toBe(1);

    engine.dispose();
    engine.dispose();
    expect(engine.disposed).toBe(true);
    expect(engine.subscriberCount).toBe(0);
    expect(fakePlaybackEngineLifecycle.disposed - disposed).toBe(1);
  });

  it('a disposed engine ignores commands and new subscriptions', () => {
    const engine = createFakePlaybackEngine();
    engine.dispose();
    const listener = vi.fn();
    engine.subscribe(listener);
    engine.togglePlayback();
    expect(engine.getState().status).toBe('paused');
    expect(engine.subscriberCount).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });
});
