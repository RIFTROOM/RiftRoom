/**
 * Expected failures of Auth operations — the same codes for the demo adapter and the HTTP adapter
 * (it maps the API's `ErrorCode` onto these). Unexpected failures (network, a bug) surface as
 * `unavailable`. Messages are presentation (presentation/copy.ts), never part of the domain.
 *
 * - `invalid-credentials` — the email / password pair is wrong. Deliberately one code: the form never
 *   says which part was wrong (DESIGN §4: no account enumeration).
 * - `email-taken` — registration with an address that already has an account.
 * - `invalid-code` / `code-expired` — a verification or reset code that does not match / is too old.
 * - `no-pending-verification` / `no-pending-reset` — the confirmation step was opened without its
 *   first step (a deep link, a reload in the demo, a second tab).
 * - `invalid-link` — a verification or reset link (its token) that is unknown, used or expired: one code.
 * - `rate-limited` — the server asks to wait before trying again (too many attempts).
 * - `busy` — another Auth operation is still running (double submit, two forms at once).
 * - `cancelled` — the operation was cancelled (the user left, signed out, the app was disposed).
 * - `unavailable` — the adapter failed unexpectedly; trying again may help.
 */
export type AuthErrorCode =
  | 'invalid-credentials'
  | 'email-taken'
  | 'invalid-code'
  | 'code-expired'
  | 'no-pending-verification'
  | 'no-pending-reset'
  | 'invalid-link'
  | 'rate-limited'
  | 'busy'
  | 'cancelled'
  | 'unavailable';

/**
 * What the app tells the user about their session once, e.g. after a restore found an expired one.
 * `session-ended` — the server no longer knows the session (signed out in another tab, revoked from another
 * device, expired); `email-verified` — the address is confirmed (the session state was then read again).
 */
export type AuthNotice = 'session-expired' | 'session-invalid' | 'session-ended' | 'signed-out' | 'password-changed' | 'email-verified';
