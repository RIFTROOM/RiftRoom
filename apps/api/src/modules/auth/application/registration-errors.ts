/*
 * Errors of the registration use cases that the inbound layer turns into HTTP answers. None carries an e-mail
 * address, handle, password, token or IP address.
 */

/** A limit of registration-limits.ts is used up. */
export class RequestRateLimitedError extends Error {
  readonly code = 'AUTH_RATE_LIMITED';

  constructor(readonly retryAfterSeconds: number) {
    super('Too many requests');
    this.name = 'RequestRateLimitedError';
  }
}

/** The limiter's store (Redis) did not answer: the request is refused rather than let through unlimited. */
export class RateLimitUnavailableError extends Error {
  readonly code = 'AUTH_RATE_LIMIT_UNAVAILABLE';

  constructor() {
    super('Rate limiting is unavailable');
    this.name = 'RateLimitUnavailableError';
  }
}
