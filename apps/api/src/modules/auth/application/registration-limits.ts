import type { RateLimit } from './ports/rate-limiter.port.js';

/*
 * Limits of registration and e-mail verification (AUTH-2, SECURITY §6 "суворі ліміти на register, resend-verify").
 * Fixed windows, counted in Redis across all API instances. Every request counts, accepted or not — a limit
 * answers the same whether or not an address has an account. Per e-mail address the canonical form counts, so
 * `Ann@x` and `ann@x` share one budget.
 *
 * Registration also hashes a password (Argon2id, ~19 MiB and tens of milliseconds each): its per-IP limit and the
 * hasher's concurrency bound (BoundedPasswordHasher) together cap that cost.
 */
const HOUR = 60 * 60;

export const REGISTER_PER_IP: RateLimit = { bucket: 'register:ip', limit: 10, windowSeconds: HOUR };
export const REGISTER_PER_EMAIL: RateLimit = { bucket: 'register:email', limit: 5, windowSeconds: HOUR };
export const RESEND_PER_IP: RateLimit = { bucket: 'resend:ip', limit: 20, windowSeconds: HOUR };
export const RESEND_PER_EMAIL: RateLimit = { bucket: 'resend:email', limit: 3, windowSeconds: HOUR };
export const VERIFY_PER_IP: RateLimit = { bucket: 'verify:ip', limit: 30, windowSeconds: 10 * 60 };
