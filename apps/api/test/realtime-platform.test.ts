import { describe, expect, it } from 'vitest';
import { CommandRateLimit } from '../src/platform/realtime/command-rate-limit.js';
import { handshakeRefusal, isAllowedOrigin } from '../src/platform/realtime/handshake.js';
import { RealtimeHub } from '../src/platform/realtime/realtime-hub.js';
import { redisTimeMs, ServerTime } from '../src/platform/realtime/server-time.js';

const USER = '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11';

describe('isAllowedOrigin (CSWSH, SECURITY §5)', () => {
  const allowed = new Set(['http://localhost:5173']);

  it('accepts only an exact allowlisted Origin', () => {
    expect(isAllowedOrigin({ origin: 'http://localhost:5173' }, allowed)).toBe(true);
    expect(isAllowedOrigin({ origin: 'http://localhost:5173/' }, allowed)).toBe(false);
    expect(isAllowedOrigin({ origin: 'http://evil.example' }, allowed)).toBe(false);
    expect(isAllowedOrigin({ origin: 'null' }, allowed)).toBe(false);
  });

  it('refuses a handshake without Origin — even with Sec-Fetch-Site: same-origin', () => {
    expect(isAllowedOrigin({}, allowed)).toBe(false);
    expect(isAllowedOrigin({ 'sec-fetch-site': 'same-origin' }, allowed)).toBe(false);
  });

  it('an empty allowlist admits nobody', () => {
    expect(isAllowedOrigin({ origin: 'http://localhost:5173' }, new Set())).toBe(false);
  });

  it('a refusal carries its code and nothing else', () => {
    const refusal = handshakeRefusal('UNAUTHENTICATED');
    expect(refusal.message).toBe('UNAUTHENTICATED');
    expect(refusal.data).toEqual({ code: 'UNAUTHENTICATED' });
  });
});

describe('CommandRateLimit', () => {
  it('allows a burst, then refills at the sustained rate', () => {
    let now = 0;
    const limit = new CommandRateLimit(3, 2, () => now);
    expect([limit.take(), limit.take(), limit.take(), limit.take()]).toEqual([true, true, true, false]);
    now += 499;
    expect(limit.take()).toBe(false);
    now += 1;
    expect(limit.take()).toBe(true);
    now += 10_000;
    expect([limit.take(), limit.take(), limit.take(), limit.take()]).toEqual([true, true, true, false]);
  });
});

describe('ServerTime (Stage 7.3)', () => {
  it('is the local clock until calibrated', () => {
    const time = new ServerTime(() => 1_000);
    expect(time.calibrated).toBe(false);
    expect(time.now()).toBe(1_000);
  });

  it('takes the offset of the sample with the smallest round trip', async () => {
    let local = 10_000;
    const time = new ServerTime(() => local);
    // Reference clock is 5 000 ms ahead. Round trips: 40, 4, 100 ms; the 4 ms sample decides.
    const trips = [40, 4, 100, 60, 80];
    let i = 0;
    const ok = await time.calibrate(async () => {
      const rtt = trips[i++]!;
      local += rtt / 2;
      const remote = local + 5_000;
      local += rtt / 2;
      return remote;
    });
    expect(ok).toBe(true);
    expect(time.offsetMs).toBe(5_000);
    expect(time.now()).toBe(local + 5_000);
  });

  it('a failed calibration keeps the last offset', async () => {
    const time = new ServerTime(() => 0);
    await time.calibrate(async () => 250);
    expect(time.offsetMs).toBe(250);
    expect(await time.calibrate(() => Promise.reject(new Error('down')))).toBe(false);
    expect(time.offsetMs).toBe(250);
  });

  it('reads Redis TIME as epoch milliseconds', () => {
    expect(redisTimeMs(['1765000000', '123456'])).toBe(1_765_000_000_123.456);
    expect(() => redisTimeMs([])).toThrow();
  });
});

describe('RealtimeHub', () => {
  it('without a server, broadcasts and disconnects do nothing', () => {
    const hub = new RealtimeHub(new ServerTime());
    expect(() => hub.disconnectSessions([USER])).not.toThrow();
    expect(() => hub.emitToUsers([USER], 'presence.changed', { userId: USER, status: 'online', at: 1 })).not.toThrow();
  });

  it('one handler per command; unknown events have none', () => {
    const hub = new RealtimeHub(new ServerTime());
    hub.handle('time.ping', () => ({ serverTime: 1 }));
    expect(() => hub.handle('time.ping', () => ({ serverTime: 2 }))).toThrow();
    expect(hub.handlerOf('time.ping')).toBeDefined();
    expect(hub.handlerOf('constructor')).toBeUndefined();
    expect(hub.handlerOf('presence.changed')).toBeUndefined();
  });

  it('a server event is checked against its contract before it is sent', () => {
    const sent: unknown[] = [];
    const server = { to: () => ({ emit: (...args: unknown[]) => sent.push(args) }) };
    const hub = new RealtimeHub(new ServerTime());
    hub.attach(server as never);
    expect(() => hub.emitToUsers([USER], 'presence.changed', { userId: USER, status: 'away' as never, at: 1 })).toThrow();
    hub.emitToUsers([USER], 'presence.changed', { userId: USER, status: 'online', at: 1 });
    expect(sent).toEqual([['presence.changed', { userId: USER, status: 'online', at: 1 }]]);
  });
});

describe('tolerantRedis (the adapter never handles its Redis promises)', () => {
  it('a rejected wrapped command is reported by name and resolves; other methods pass through untouched', async () => {
    const { tolerantRedis } = await import('../src/platform/realtime/realtime-gateway.js');
    const client = {
      subscribe: () => Promise.reject(new Error('Connection is closed.')),
      publish: () => Promise.resolve(1),
      get: () => Promise.reject(new Error('not wrapped')),
      status: 'ready',
    };
    const failures: string[] = [];
    const wrapped = tolerantRedis(client as never, ['subscribe', 'publish'], (command) => failures.push(command)) as unknown as typeof client;
    await expect(wrapped.subscribe()).resolves.toBeUndefined();
    await expect(wrapped.publish()).resolves.toBe(1);
    await expect(wrapped.get()).rejects.toThrow('not wrapped');
    expect(wrapped.status).toBe('ready');
    expect(failures).toEqual(['subscribe']);
  });
});
