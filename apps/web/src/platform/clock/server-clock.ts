/**
 * ServerClock (ARCHITECTURE §6 `clock`, Stage 7.3): the estimate of the server's room time — the API's clock aligned to
 * Redis TIME, the same on every instance — from `time.ping` round trips. Of each burst of samples the one with the
 * smallest round trip wins (its midpoint is the most precise); until the first sync the local clock is used as is.
 * Playback (Stage 8) schedules against `now()`; nothing here trusts the client clock to be right.
 */
export interface ServerClock {
  /** Estimated room time, epoch milliseconds. */
  now(): number;
  /** Estimated server − local offset (ms), or null before the first successful sync. */
  offsetMs(): number | null;
  /** The round trip of the sample in use, or null. */
  rttMs(): number | null;
  /** Measures again (after every (re)connect, and every `resyncMs` meanwhile). Resolves to whether a sample was taken. */
  sync(): Promise<boolean>;
  dispose(): void;
}

export interface ServerClockOptions {
  /** One `time.ping`: the server's time, or null when there is no answer. */
  readonly ping: () => Promise<number | null>;
  readonly localNow?: () => number;
  /** Samples per sync. */
  readonly samples?: number;
}

export function createServerClock({ ping, localNow = Date.now, samples = 5 }: ServerClockOptions): ServerClock {
  let offset: number | null = null;
  let rtt: number | null = null;
  let running: Promise<boolean> | null = null;
  let disposed = false;

  async function measure(): Promise<boolean> {
    let best: { rtt: number; offset: number } | null = null;
    for (let i = 0; i < samples; i += 1) {
      if (disposed) return false;
      const sent = localNow();
      const server = await ping().catch(() => null);
      const received = localNow();
      if (server === null) continue;
      const trip = Math.max(0, received - sent);
      const sample = { rtt: trip, offset: server + trip / 2 - received };
      if (best === null || sample.rtt < best.rtt) best = sample;
    }
    if (best === null || disposed) return false;
    offset = best.offset;
    rtt = best.rtt;
    return true;
  }

  return {
    now: () => Math.round(localNow() + (offset ?? 0)),
    offsetMs: () => offset,
    rttMs: () => rtt,
    sync() {
      running ??= measure().finally(() => {
        running = null;
      });
      return running;
    },
    dispose() {
      disposed = true;
    },
  };
}

/** The clock without a server (the demo): local time, never synced. */
export function createLocalClock(localNow: () => number = Date.now): ServerClock {
  return { now: () => localNow(), offsetMs: () => null, rttMs: () => null, sync: () => Promise.resolve(false), dispose: () => undefined };
}
