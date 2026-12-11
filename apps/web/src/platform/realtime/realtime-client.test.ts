import { beforeEach, describe, expect, it } from 'vitest';
import { backoffDelay, DEFAULT_BACKOFF } from './backoff';
import { createFakeRealtimeSocket, type FakeRealtimeSocket } from './fake-realtime-socket';
import { createRealtimeClient, SERVER_DISCONNECT_SPREAD_MS, type RealtimeClient, type RealtimeStatus } from './realtime-client';

const USER = '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11';

/** Manual timers: the test decides when a scheduled retry runs. */
function manualTimers() {
  const pending = new Map<number, { callback: () => void; ms: number }>();
  let next = 0;
  return {
    pending,
    setTimeout: (callback: () => void, ms: number) => (pending.set(++next, { callback, ms }), next),
    clearTimeout: (handle: unknown) => void pending.delete(handle as number),
    runAll() {
      const due = [...pending.values()];
      pending.clear();
      for (const { callback } of due) callback();
    },
    delays: () => [...pending.values()].map(({ ms }) => ms),
  };
}

let socket: FakeRealtimeSocket;
let timers: ReturnType<typeof manualTimers>;
let client: RealtimeClient;
let statuses: RealtimeStatus[];

beforeEach(() => {
  socket = createFakeRealtimeSocket();
  timers = manualTimers();
  client = createRealtimeClient({ socket, timers, random: () => 0.5 });
  statuses = [];
  client.subscribeStatus((status) => statuses.push(status));
});

describe('backoffDelay', () => {
  it('grows exponentially to the ceiling, with half of it random — never zero', () => {
    const options = { baseMs: 1_000, maxMs: 30_000 };
    expect(backoffDelay(0, 0, options)).toBe(500);
    expect(backoffDelay(0, 0.999, options)).toBe(1_000);
    expect(backoffDelay(3, 0, options)).toBe(4_000);
    expect(backoffDelay(10, 0, options)).toBe(15_000);
    expect(backoffDelay(10, 0.999, options)).toBeLessThanOrEqual(30_000);
  });

  it('jitter spreads many clients over the window', () => {
    const delays = new Set(Array.from({ length: 50 }, (_, i) => backoffDelay(4, i / 50)));
    expect(delays.size).toBeGreaterThan(40);
  });
});

describe('RealtimeClient', () => {
  it('connects only when started, once, and is idle again when stopped', () => {
    expect(socket.connects).toBe(0);
    client.start();
    client.start();
    expect(socket.connects).toBe(1);
    socket.serverConnect();
    expect(client.status()).toBe('online');
    client.stop();
    expect(client.status()).toBe('idle');
    expect(socket.connected).toBe(false);
    expect(statuses).toEqual(['connecting', 'online', 'idle']);
  });

  it('a lost connection is retried with growing, jittered delays; a reconnect runs the hooks with reconnect: true', () => {
    const seen: boolean[] = [];
    client.onConnect(({ reconnect }) => seen.push(reconnect));
    client.start();
    socket.serverConnect();
    socket.serverDisconnect('transport close');
    expect(client.status()).toBe('reconnecting');
    expect(timers.delays()).toEqual([750]);
    timers.runAll();
    socket.serverRefuse(undefined); // the network is still down
    expect(timers.delays()).toEqual([1_500]);
    timers.runAll();
    socket.serverConnect();
    expect(seen).toEqual([false, true]);
    expect(socket.connects).toBe(3);
    // Back online: the next loss starts from the first delay again.
    socket.serverDisconnect('ping timeout');
    expect(timers.delays()).toEqual([750]);
  });

  it('a refused session is not retried; it is reported once; a new start tries again', () => {
    let ended = 0;
    client.onSessionEnded(() => (ended += 1));
    client.start();
    socket.serverRefuse('UNAUTHENTICATED');
    expect(client.status()).toBe('refused');
    expect(timers.pending.size).toBe(0);
    expect(ended).toBe(1);
    client.stop();
    client.start();
    expect(socket.connects).toBe(2);
  });

  it('session.ended, then the server disconnect: reported, and no reconnection storm', () => {
    let ended = 0;
    client.onSessionEnded(() => (ended += 1));
    client.start();
    socket.serverConnect();
    socket.serverEvent('session.ended', {});
    socket.serverDisconnect('io server disconnect');
    expect(ended).toBe(1);
    expect(client.status()).toBe('refused');
    expect(timers.pending.size).toBe(0);
  });

  it('a server disconnect without session.ended (an instance shutting down): the first attempt is spread over the window, then the backoff', () => {
    for (const [random, delay] of [
      [0, 0],
      [0.5, SERVER_DISCONNECT_SPREAD_MS / 2],
      [0.999, Math.round(0.999 * SERVER_DISCONNECT_SPREAD_MS)],
    ] as const) {
      const fake = createFakeRealtimeSocket();
      const clock = manualTimers();
      const spread = createRealtimeClient({ socket: fake, timers: clock, random: () => random });
      spread.start();
      fake.serverConnect();
      fake.serverDisconnect('io server disconnect');
      expect(spread.status()).toBe('reconnecting');
      expect(clock.delays()).toEqual([delay]);
      // That attempt fails too (the new instance is not up yet): the backoff goes on from its second step.
      clock.runAll();
      fake.serverRefuse('SERVICE_UNAVAILABLE');
      expect(clock.delays()).toEqual([backoffDelay(1, random, DEFAULT_BACKOFF)]);
      spread.dispose();
    }
  });

  it('a store outage or too many connections backs off (not refused)', () => {
    client.start();
    socket.serverRefuse('SERVICE_UNAVAILABLE');
    expect(client.status()).toBe('reconnecting');
    timers.runAll();
    socket.serverRefuse('TOO_MANY_CONNECTIONS');
    expect(client.status()).toBe('reconnecting');
    expect(timers.pending.size).toBe(1);
  });

  it('stop cancels a scheduled retry', () => {
    client.start();
    socket.serverRefuse(undefined);
    expect(timers.pending.size).toBe(1);
    client.stop();
    expect(timers.pending.size).toBe(0);
  });

  it('commands: offline → UNAVAILABLE without sending; the ack is checked against the contract', async () => {
    expect(await client.command('time.ping', {})).toEqual({ ok: false, code: 'UNAVAILABLE' });
    expect(socket.requests).toEqual([]);
    client.start();
    socket.serverConnect();
    socket.answer = () => Promise.resolve({ ok: true, data: { serverTime: 42 } });
    expect(await client.command('time.ping', {})).toEqual({ ok: true, data: { serverTime: 42 } });
    socket.answer = () => Promise.resolve({ ok: true, data: { serverTime: 'soon' } });
    expect(await client.command('time.ping', {})).toEqual({ ok: false, code: 'INTERNAL' });
    socket.answer = () => Promise.resolve({ ok: false, code: 'RATE_LIMITED' });
    expect(await client.command('time.ping', {})).toEqual({ ok: false, code: 'RATE_LIMITED' });
    socket.answer = () => Promise.reject(new Error('operation has timed out'));
    expect(await client.command('time.ping', {})).toEqual({ ok: false, code: 'UNAVAILABLE' });
    expect(await client.command('time.ping', { extra: 1 } as never)).toEqual({ ok: false, code: 'INVALID_PAYLOAD' });
  });

  it('server events reach their listeners only when they match the contract', () => {
    const received: unknown[] = [];
    const off = client.on('presence.changed', (payload) => received.push(payload));
    client.start();
    socket.serverConnect();
    socket.serverEvent('presence.changed', { userId: USER, status: 'online', at: 1 });
    socket.serverEvent('presence.changed', { userId: USER, status: 'away', at: 1 });
    socket.serverEvent('constructor', {});
    off();
    socket.serverEvent('presence.changed', { userId: USER, status: 'offline', at: 2 });
    expect(received).toEqual([{ userId: USER, status: 'online', at: 1 }]);
  });

  it('rule F6 guard: a second live singleton client throws; after dispose (HMR) a new one is fine', () => {
    const first = createRealtimeClient({ socket: createFakeRealtimeSocket(), singleton: true });
    expect(() => createRealtimeClient({ socket: createFakeRealtimeSocket(), singleton: true })).toThrow(/second RealtimeClient/);
    first.dispose();
    createRealtimeClient({ socket: createFakeRealtimeSocket(), singleton: true }).dispose();
  });

  it('dispose closes everything; later calls do nothing', () => {
    client.start();
    socket.serverConnect();
    client.dispose();
    expect(socket.connected).toBe(false);
    client.start();
    expect(socket.connects).toBe(1);
  });
});
