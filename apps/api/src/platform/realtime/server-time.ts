/** Reads the reference clock (Redis TIME) in epoch milliseconds. */
export type ReferenceClock = () => Promise<number>;

/** Samples per calibration: the one with the smallest round trip wins (its midpoint is the most precise). */
const SAMPLES = 5;

/**
 * The "room time" of the API (Stage 7.3, ADR-0004, SECURITY §5: the server does not trust the client's time, and the
 * instances do not trust each other's): this instance's clock corrected by its offset to Redis TIME, so every
 * instance answers the same time. Before the first calibration (or while Redis is unreachable at start) the offset is
 * 0 — the instance's own clock; a failed recalibration keeps the last offset.
 */
export class ServerTime {
  private offset = 0;
  private calibratedAt: number | null = null;

  constructor(private readonly localNow: () => number = Date.now) {}

  /** Room time, epoch milliseconds (integer). */
  now(): number {
    return Math.round(this.localNow() + this.offset);
  }

  /** The current offset to the reference clock (ms; positive: this instance is behind). */
  get offsetMs(): number {
    return this.offset;
  }

  get calibrated(): boolean {
    return this.calibratedAt !== null;
  }

  /**
   * Measures the offset again: SAMPLES sequential reads, the sample with the smallest round trip decides
   * (offset = reference + rtt/2 − local time at the answer). Resolves to whether a sample was taken.
   */
  async calibrate(reference: ReferenceClock): Promise<boolean> {
    let best: { rtt: number; offset: number } | null = null;
    for (let i = 0; i < SAMPLES; i += 1) {
      const sent = this.localNow();
      let remote: number;
      try {
        remote = await reference();
      } catch {
        continue;
      }
      const received = this.localNow();
      const rtt = Math.max(0, received - sent);
      const offset = remote + rtt / 2 - received;
      if (best === null || rtt < best.rtt) best = { rtt, offset };
    }
    if (best === null) return false;
    this.offset = best.offset;
    this.calibratedAt = this.localNow();
    return true;
  }
}

/** Redis TIME (`[seconds, microseconds]`) in epoch milliseconds. */
export function redisTimeMs([seconds = Number.NaN, microseconds = 0]: readonly (string | number)[]): number {
  const ms = Number(seconds) * 1000 + Number(microseconds) / 1000;
  if (!Number.isFinite(ms)) throw new Error('Unexpected TIME reply');
  return ms;
}
