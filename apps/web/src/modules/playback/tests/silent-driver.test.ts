import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriverEvent } from '../application/ports/playback-driver.port';
import { createDemoResolver, createSilentDriver } from '../infrastructure/demo';

const media = { kind: 'stream', url: 'demo:10000', mimeType: 'audio/x-demo' } as const;

describe('the silent driver of the demo', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('counts time only while it plays, and ends', async () => {
    const driver = createSilentDriver();
    const events: DriverEvent['type'][] = [];
    driver.subscribe(({ type }) => events.push(type));
    await driver.load(media, { positionMs: 4_000 });
    vi.advanceTimersByTime(3_000);
    expect([driver.positionMs(), driver.durationMs(), events]).toEqual([4_000, 10_000, []]);
    driver.play();
    vi.advanceTimersByTime(2_000);
    driver.pause();
    vi.advanceTimersByTime(2_000);
    expect(driver.positionMs()).toBe(6_000);
    driver.seek(9_000);
    driver.play();
    vi.advanceTimersByTime(3_000);
    expect(driver.positionMs()).toBe(10_000);
    expect(events.filter((type) => type !== 'position')).toEqual(['started', 'stopped', 'started', 'ended']);
    driver.play();
    expect(driver.positionMs()).toBe(0);
    driver.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('time can stand still, and only demo media is taken', async () => {
    const driver = createSilentDriver({ ticking: false });
    await driver.load(media, { positionMs: 4_000 });
    driver.play();
    vi.advanceTimersByTime(60_000);
    expect(driver.positionMs()).toBe(4_000);
    await expect(driver.load({ ...media, url: '/api/music/tracks/1/audio' }, { positionMs: 0 })).rejects.toMatchObject({ code: 'unsupported' });
  });

  it('the resolver knows the demo catalogue alone', async () => {
    const resolver = createDemoResolver(new Map([['t1', 10_000]]));
    const { signal } = new AbortController();
    expect(await resolver.resolve('t1', { signal })).toMatchObject({ provider: 'demo', media });
    await expect(resolver.resolve('t9', { signal })).rejects.toMatchObject({ code: 'unavailable' });
  });
});
