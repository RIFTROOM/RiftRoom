import type { SessionCookieConfig } from '../../config/session-cookie-config.js';

/*
 * Reading and writing the session cookie (SECURITY §2): `HttpOnly; Secure; SameSite=Lax; Path=/`, no Domain.
 * No cookie library: one cookie, one name, a fixed format. The token is never logged; request logging
 * (platform/observability) records no headers.
 */

/** Characters a cookie value may hold (RFC 6265 cookie-octet); our tokens are base64url, a subset. */
const COOKIE_VALUE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/;

/**
 * The session token from a `Cookie` request header, or null when there is none. Null also when the cookie
 * appears more than once — a sign of cookie tossing from a sibling site; no guess is made which one is ours.
 */
export function readSessionToken(cookieHeader: string | readonly string[] | undefined, { name }: SessionCookieConfig): string | null {
  if (cookieHeader === undefined) return null;
  const header = typeof cookieHeader === 'string' ? cookieHeader : cookieHeader.join('; ');
  const values = header
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => pair.startsWith(`${name}=`))
    .map((pair) => pair.slice(name.length + 1));
  if (values.length !== 1) return null;
  const [value] = values as [string];
  return value !== '' && COOKIE_VALUE.test(value) ? value : null;
}

/** `Set-Cookie` for a new session, expiring with the session's absolute expiry (the server enforces the rest). */
export function sessionCookieHeader(token: string, expiresAt: Date, config: SessionCookieConfig): string {
  if (token === '' || !COOKIE_VALUE.test(token)) throw new Error('A session token must be a non-empty cookie value');
  return attributes(`${config.name}=${token}`, config, [`Expires=${expiresAt.toUTCString()}`]);
}

/** `Set-Cookie` that removes the session cookie (sign-out). */
export function clearedSessionCookieHeader(config: SessionCookieConfig): string {
  return attributes(`${config.name}=`, config, ['Expires=Thu, 01 Jan 1970 00:00:00 GMT', 'Max-Age=0']);
}

function attributes(pair: string, { secure }: SessionCookieConfig, extra: readonly string[]): string {
  return [pair, 'Path=/', ...extra, 'HttpOnly', ...(secure ? ['Secure'] : []), 'SameSite=Lax'].join('; ');
}
