import { describe, expect, it } from 'vitest';
import {
  DEVELOPMENT_SESSION_COOKIE,
  SECURE_SESSION_COOKIE,
  loadSessionCookieConfig,
  type SessionCookieConfig,
} from '../src/platform/config/session-cookie-config.js';
import { ApiConfigError } from '../src/platform/config/api-config.js';
import { clearedSessionCookieHeader, readSessionToken, sessionCookieHeader } from '../src/platform/http/session/session-cookie.js';

const secure: SessionCookieConfig = { name: SECURE_SESSION_COOKIE, secure: true };
const development: SessionCookieConfig = { name: DEVELOPMENT_SESSION_COOKIE, secure: false };
const TOKEN = 'Q2hlY2tlZC10b2tlbi12YWx1ZS0zMi1ieXRlcy1sb25n';

describe('loadSessionCookieConfig', () => {
  it('defaults to the secure __Host- cookie', () => {
    expect(loadSessionCookieConfig({})).toEqual(secure);
    expect(loadSessionCookieConfig({ RIFTROOM_SESSION_COOKIE_SECURE: '' })).toEqual(secure);
    expect(loadSessionCookieConfig({ RIFTROOM_SESSION_COOKIE_SECURE: 'true', NODE_ENV: 'production' })).toEqual(secure);
  });

  it('allows the plain-http development cookie only outside production', () => {
    expect(loadSessionCookieConfig({ RIFTROOM_SESSION_COOKIE_SECURE: 'false' })).toEqual(development);
    expect(loadSessionCookieConfig({ RIFTROOM_SESSION_COOKIE_SECURE: 'false', NODE_ENV: 'development' })).toEqual(development);
    expect(() => loadSessionCookieConfig({ RIFTROOM_SESSION_COOKIE_SECURE: 'false', NODE_ENV: 'production' })).toThrow(ApiConfigError);
  });

  it('rejects anything but true / false, naming the key, not the value', () => {
    expect(() => loadSessionCookieConfig({ RIFTROOM_SESSION_COOKIE_SECURE: 'nope-7f3a' })).toThrow(/RIFTROOM_SESSION_COOKIE_SECURE/);
    expect(() => loadSessionCookieConfig({ RIFTROOM_SESSION_COOKIE_SECURE: 'nope-7f3a' })).not.toThrow(/7f3a/);
  });
});

describe('session cookie header (SECURITY §2)', () => {
  it('production: __Host-rr_session; HttpOnly; Secure; SameSite=Lax; Path=/; no Domain', () => {
    const header = sessionCookieHeader(TOKEN, new Date('2027-03-04T10:00:00.000Z'), secure);
    expect(header).toBe(`__Host-rr_session=${TOKEN}; Path=/; Expires=Thu, 04 Mar 2027 10:00:00 GMT; HttpOnly; Secure; SameSite=Lax`);
    expect(header).not.toMatch(/Domain/i);
  });

  it('local development: rr_session without Secure', () => {
    expect(sessionCookieHeader(TOKEN, new Date('2027-03-04T10:00:00.000Z'), development)).toBe(
      `rr_session=${TOKEN}; Path=/; Expires=Thu, 04 Mar 2027 10:00:00 GMT; HttpOnly; SameSite=Lax`,
    );
  });

  it('clears the cookie with the same attributes', () => {
    expect(clearedSessionCookieHeader(secure)).toBe(
      '__Host-rr_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    );
  });

  it('refuses a value that would break the header', () => {
    for (const bad of ['', 'a;b', 'a b', 'a,b', 'a"b', 'a\\b', 'ї']) {
      expect(() => sessionCookieHeader(bad, new Date(), secure)).toThrow();
    }
  });
});

describe('readSessionToken', () => {
  it('finds the session cookie among others', () => {
    expect(readSessionToken(`theme=dark; __Host-rr_session=${TOKEN}; lang=uk`, secure)).toBe(TOKEN);
    expect(readSessionToken(`rr_session=${TOKEN}`, development)).toBe(TOKEN);
  });

  it('ignores a cookie of the other mode and look-alike names', () => {
    expect(readSessionToken(`rr_session=${TOKEN}`, secure)).toBeNull();
    expect(readSessionToken(`x__Host-rr_session=${TOKEN}; __Host-rr_session_old=${TOKEN}`, secure)).toBeNull();
  });

  it('refuses a duplicated session cookie (cookie tossing) instead of guessing', () => {
    expect(readSessionToken(`__Host-rr_session=${TOKEN}; __Host-rr_session=${TOKEN}x`, secure)).toBeNull();
    expect(readSessionToken([`__Host-rr_session=${TOKEN}`, `__Host-rr_session=other`], secure)).toBeNull();
  });

  it('finds nothing without a header, with an empty value or with characters a cookie cannot hold', () => {
    expect(readSessionToken(undefined, secure)).toBeNull();
    expect(readSessionToken('', secure)).toBeNull();
    expect(readSessionToken('__Host-rr_session=', secure)).toBeNull();
    expect(readSessionToken('__Host-rr_session="quoted"', secure)).toBeNull();
  });
});
