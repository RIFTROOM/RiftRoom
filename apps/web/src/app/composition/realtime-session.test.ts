import { describe, expect, it } from 'vitest';
import type { AuthModuleApi, AuthState } from '../../modules/auth';
import type { ServerClock } from '../../platform/clock/server-clock';
import { createFakeRealtimeSocket } from '../../platform/realtime/fake-realtime-socket';
import { createRealtimeClient } from '../../platform/realtime/realtime-client';
import { bindRealtimeToSession, CLOCK_RESYNC_MS } from './realtime-session';

const A = '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a';
const B = '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11';
const signedIn = (id: string) => ({ status: 'authenticated', session: { kind: 'account', user: { id } } }) as unknown as AuthState;
const guest = { status: 'guest', session: null } as unknown as AuthState;
const demo = { status: 'authenticated', session: { kind: 'demo', user: { id: A } } } as unknown as AuthState;

/** Lets the refreshSession promise chain run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Auth as the binding sees it: a store and refreshSession, whose answer the test sets. */
function fakeAuth(initial: AuthState) {
  let state = initial;
  let afterRefresh: AuthState | null = null;
  const listeners = new Set<(state: AuthState) => void>();
  let refreshes = 0;
  const set = (next: AuthState) => {
    state = next;
    for (const listener of listeners) listener(next);
  };
  const auth = {
    store: {
      getState: () => state,
      subscribe: (listener: (state: AuthState) => void) => (listeners.add(listener), () => listeners.delete(listener)),
    },
    useCases: {
      refreshSession: () => {
        refreshes += 1;
        if (afterRefresh !== null) set(afterRefresh);
        return Promise.resolve();
      },
    },
  } as unknown as AuthModuleApi;
  return { auth, set, answerRefreshWith: (next: AuthState) => void (afterRefresh = next), refreshes: () => refreshes };
}

function setup(initial: AuthState) {
  const socket = createFakeRealtimeSocket();
  const realtime = createRealtimeClient({ socket, random: () => 0.5, timers: { setTimeout: () => 0, clearTimeout: () => undefined } });
  let syncs = 0;
  const clock = { sync: () => (syncs += 1, Promise.resolve(true)) } as unknown as ServerClock;
  const intervals: (() => void)[] = [];
  const auth = fakeAuth(initial);
  const unbind = bindRealtimeToSession(
    { auth: auth.auth, realtime, clock },
    { setInterval: (callback) => intervals.push(callback), clearInterval: () => undefined },
  );
  return { socket, realtime, auth, unbind, syncs: () => syncs, tick: () => intervals.forEach((run) => run()) };
}

describe('bindRealtimeToSession (Stage 7.2)', () => {
  it('connects only for a signed-in account — never for a guest or the demo session', () => {
    for (const state of [guest, demo]) expect(setup(state).socket.connects).toBe(0);
    const { socket } = setup(signedIn(A));
    expect(socket.connects).toBe(1);
  });

  it('another account: the old connection closes before the new one opens; signing out closes it', () => {
    const { socket, auth } = setup(signedIn(A));
    socket.serverConnect();
    auth.set(signedIn(A)); // the same account again: nothing happens
    expect([socket.connects, socket.disconnects]).toEqual([1, 0]);
    auth.set(signedIn(B));
    expect([socket.connects, socket.disconnects]).toEqual([2, 1]);
    auth.set(guest);
    expect(socket.disconnects).toBe(2);
  });

  it('every (re)connect syncs the clock, and every CLOCK_RESYNC_MS while online', () => {
    const { socket, syncs, tick } = setup(signedIn(A));
    expect(CLOCK_RESYNC_MS).toBe(300_000);
    tick();
    expect(syncs()).toBe(0); // not online yet
    socket.serverConnect();
    expect(syncs()).toBe(1);
    tick();
    expect(syncs()).toBe(2);
  });

  it('a refused session while Auth still sees the account: one fresh attempt per working connection, never a loop', async () => {
    const { socket, realtime, auth } = setup(signedIn(A));
    auth.answerRefreshWith(signedIn(A));
    socket.serverRefuse('UNAUTHENTICATED');
    await flush();
    expect(socket.connects).toBe(2);
    socket.serverRefuse('UNAUTHENTICATED');
    await flush();
    expect(socket.connects).toBe(2); // no second retry in a row
    expect(realtime.status()).toBe('refused');

    // A sign-in that works again (Auth says so) — then, later, another race: it gets its fresh attempt again.
    auth.set(guest);
    auth.set(signedIn(A));
    socket.serverConnect();
    socket.serverRefuse('UNAUTHENTICATED');
    await flush();
    const before = socket.connects;
    socket.serverConnect(); // the fresh attempt connected
    socket.serverDisconnect('transport close');
    socket.serverRefuse('UNAUTHENTICATED');
    await flush();
    expect(socket.connects).toBe(before + 1);
    expect(auth.refreshes()).toBe(4);
  });

  it('the session ended: Auth reads it again, the tab becomes a guest, the socket stays closed; unbinding stops it', async () => {
    const { socket, realtime, auth, unbind } = setup(signedIn(A));
    socket.serverConnect();
    auth.answerRefreshWith(guest);
    socket.serverEvent('session.ended', {});
    socket.serverDisconnect('io server disconnect');
    await flush();
    expect(auth.refreshes()).toBe(1);
    expect(realtime.status()).toBe('idle');
    expect(socket.connects).toBe(1);
    auth.set(signedIn(A));
    expect(socket.connects).toBe(2);
    unbind();
    expect(realtime.status()).toBe('idle');
  });
});
