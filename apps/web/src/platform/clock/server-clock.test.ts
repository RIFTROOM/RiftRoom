import { describe, expect, it } from 'vitest';
import { createLocalClock, createServerClock } from './server-clock';

describe('ServerClock', () => {
  it('is the local clock until synced', () => {
    const clock = createServerClock({ ping: () => Promise.resolve(null), localNow: () => 1_000 });
    expect(clock.now()).toBe(1_000);
    expect(clock.offsetMs()).toBeNull();
  });

  it('keeps the sample with the smallest round trip', async () => {
    let local = 50_000;
    const trips = [120, 30, 8, 60, 200];
    let i = 0;
    const clock = createServerClock({
      localNow: () => local,
      ping: async () => {
        const rtt = trips[i++]!;
        local += rtt / 2;
        const server = local - 2_000; // the server is 2 s behind this machine
        local += rtt / 2;
        return server;
      },
    });
    expect(await clock.sync()).toBe(true);
    expect(clock.offsetMs()).toBe(-2_000);
    expect(clock.rttMs()).toBe(8);
    expect(clock.now()).toBe(local - 2_000);
  });

  it('a sync without any answer keeps the previous estimate; concurrent syncs share one run', async () => {
    let answer: number | null = 10;
    let pings = 0;
    const clock = createServerClock({ localNow: () => 0, samples: 2, ping: async () => (pings += 1, answer) });
    await Promise.all([clock.sync(), clock.sync()]);
    expect(pings).toBe(2);
    expect(clock.offsetMs()).toBe(10);
    answer = null;
    expect(await clock.sync()).toBe(false);
    expect(clock.offsetMs()).toBe(10);
  });

  it('the demo clock never syncs', async () => {
    const clock = createLocalClock(() => 5);
    expect(await clock.sync()).toBe(false);
    expect(clock.now()).toBe(5);
  });
});
