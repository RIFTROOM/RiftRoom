/** Reconnection delays (ARCHITECTURE §9, ROADMAP 7.2 risk: a reconnect storm after a deploy). */
export interface Backoff {
  /** First delay. */
  readonly baseMs: number;
  /** Ceiling of the exponential part. */
  readonly maxMs: number;
}

export const DEFAULT_BACKOFF: Backoff = Object.freeze({ baseMs: 1_000, maxMs: 30_000 });

/**
 * Exponential backoff with "equal jitter": half of the exponential delay is fixed, the other half random. Never zero (no
 * tight loop), never above `maxMs`, and thousands of tabs dropped by one deploy spread over the window instead of
 * returning together. `attempt` counts from 0; `random` is in [0, 1).
 */
export function backoffDelay(attempt: number, random: number, { baseMs, maxMs }: Backoff = DEFAULT_BACKOFF): number {
  const ceiling = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.round(ceiling / 2 + random * (ceiling / 2));
}
