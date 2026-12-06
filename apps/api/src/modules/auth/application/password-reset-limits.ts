import type { RateLimit } from './ports/rate-limiter.port.js';

/*
 * Limits of password reset (AUTH-5, SECURITY §6). Fixed windows in Redis across all API instances, like the limits of
 * registration-limits.ts: every request counts, accepted or not, so a limit answers the same whether or not an
 * address has an account; per e-mail address the canonical form counts. A store that does not answer refuses the
 * request (fail closed). A reset also hashes the new password: its per-IP limit and the hasher's concurrency bound
 * (BoundedPasswordHasher) together cap that cost.
 */
const HOUR = 60 * 60;

export const FORGOT_PASSWORD_PER_IP: RateLimit = { bucket: 'forgot:ip', limit: 20, windowSeconds: HOUR };
export const FORGOT_PASSWORD_PER_EMAIL: RateLimit = { bucket: 'forgot:email', limit: 3, windowSeconds: HOUR };
export const RESET_PASSWORD_PER_IP: RateLimit = { bucket: 'reset:ip', limit: 30, windowSeconds: 10 * 60 };
