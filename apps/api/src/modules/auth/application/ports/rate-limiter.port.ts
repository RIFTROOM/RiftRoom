/** Nest token of the port. */
export const RATE_LIMITER = Symbol('RateLimiter');

/** A fixed-window limit: at most `limit` hits per `windowSeconds` for one subject of one bucket. */
export interface RateLimit {
  /** A short fixed name, part of the key: `register:ip`, `resend:email`… */
  readonly bucket: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

export type RateLimitDecision = { readonly allowed: true } | { readonly allowed: false; readonly retryAfterSeconds: number };

/**
 * Counting limiter shared by every API instance (Redis; ARCHITECTURE §9.2). The subject (an IP address, an e-mail
 * address) is personal data: the adapter keys only a hash of it, never the value. Any failure of the store rejects —
 * the caller refuses the request then (fail closed), it never skips the limit.
 */
export interface RateLimiter {
  /** Counts one hit of `subject` against `limit` and says whether it is within the limit. */
  hit(limit: RateLimit, subject: string): Promise<RateLimitDecision>;
}
