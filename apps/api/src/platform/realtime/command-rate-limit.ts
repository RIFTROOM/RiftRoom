/**
 * Token bucket of one socket's commands: `burst` at once, refilled at `perSecond`. In memory: a socket lives on one
 * instance, so its bucket does too. Time comes from a monotonic clock (milliseconds), injected for tests.
 */
export class CommandRateLimit {
  private tokens: number;
  private last: number;

  constructor(
    private readonly burst: number,
    private readonly perSecond: number,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.tokens = burst;
    this.last = now();
  }

  /** Takes one token: true if the command may run, false if it is over the limit (nothing is queued). */
  take(): boolean {
    const now = this.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
