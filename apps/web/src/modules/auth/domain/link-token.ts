/*
 * The token of a verification or reset link (`/verify-email#token=…`, `/reset-password#token=…` — the contract's
 * VERIFY_EMAIL_PAGE / RESET_PASSWORD_PAGE with `token` in the fragment, so it never reaches a server log or a
 * Referer). The page reads it once, keeps it in memory only and removes it from the address bar and history at once.
 */

/** The fragment parameter of both links (the contract's VERIFY_EMAIL_TOKEN_PARAMETER / RESET_PASSWORD_TOKEN_PARAMETER). */
export const LINK_TOKEN_PARAMETER = 'token';

// The server issues 256-bit base64url tokens (43 characters) and accepts at most 128 characters.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

/** "#token=abc…" → "abc…"; null when the fragment carries no token of a plausible shape. */
export function readLinkToken(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get(LINK_TOKEN_PARAMETER);
  return token !== null && TOKEN_PATTERN.test(token) ? token : null;
}
