import type { AuthModuleApi, AuthState } from '../../modules/auth';
import type { ServerClock } from '../../platform/clock/server-clock';
import type { RealtimeClient } from '../../platform/realtime/realtime-client';

/** How often the ServerClock is measured again while the connection stays up (besides every (re)connect). */
export const CLOCK_RESYNC_MS = 5 * 60_000;

export interface RealtimeSessionTimers {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const SYSTEM_TIMERS: RealtimeSessionTimers = {
  setInterval: (callback, ms) => globalThis.setInterval(callback, ms),
  clearInterval: (handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>),
};

/** The account the connection (and the music library, music-session.ts) belongs to: a signed-in, verified account session — nothing for a guest or the demo. */
export function accountOf(state: AuthState): string | null {
  return state.status === 'authenticated' && state.session?.kind === 'account' ? state.session.user.id : null;
}

/**
 * Binds the tab's one RealtimeClient to the Auth module (composition root: Auth knows nothing of realtime, the platform
 * nothing of Auth):
 *
 * - a signed-in account → `start` (once — navigation and moving widgets do not touch it); another account or none →
 *   `stop` first, so a socket never outlives its session in this tab;
 * - the server refused or ended the session → Auth reads the session again (it decides: usually the tab becomes a
 *   guest); if Auth still sees the same account signed in, ONE fresh attempt (a new sign-in raced the old socket) —
 *   one per working connection, never a loop;
 * - every (re)connect → ServerClock measures again (ARCHITECTURE §9.3), and every CLOCK_RESYNC_MS while online.
 *
 * Returns the unbinding.
 */
export function bindRealtimeToSession(
  { auth, realtime, clock }: { auth: AuthModuleApi; realtime: RealtimeClient; clock: ServerClock },
  timers: RealtimeSessionTimers = SYSTEM_TIMERS,
): () => void {
  let account: string | null = null;
  let retried = false;
  const apply = (state: AuthState) => {
    const next = accountOf(state);
    if (next === account) return;
    realtime.stop();
    account = next;
    retried = false;
    if (next !== null) realtime.start();
  };
  const unsubscribe = auth.store.subscribe(apply);
  apply(auth.store.getState());

  const offConnect = realtime.onConnect(() => {
    // A working connection: a later refusal of the same account gets its one fresh attempt again.
    retried = false;
    void clock.sync();
  });
  const offEnded = realtime.onSessionEnded(() => {
    const ended = account;
    void auth.useCases.refreshSession().then(() => {
      if (ended === null || account !== ended || retried || realtime.status() !== 'refused') return;
      retried = true;
      realtime.stop();
      realtime.start();
    });
  });
  const resync = timers.setInterval(() => {
    if (realtime.status() === 'online') void clock.sync();
  }, CLOCK_RESYNC_MS);

  return () => {
    unsubscribe();
    offConnect();
    offEnded();
    timers.clearInterval(resync);
    realtime.stop();
  };
}
