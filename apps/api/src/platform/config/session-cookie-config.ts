import { z } from 'zod';
import { ApiConfigError } from './api-config.js';

const SECURE_REQUIREMENT = 'must be true or false';
const PRODUCTION_REQUIREMENT = 'must not be false when NODE_ENV is production: the session cookie must be Secure';

/** SECURITY §2: the production cookie — `__Host-` forbids a Domain attribute and requires Secure and Path=/. */
export const SECURE_SESSION_COOKIE = '__Host-rr_session';
/** Local development over http://localhost only: a `__Host-` cookie cannot be set without Secure. */
export const DEVELOPMENT_SESSION_COOKIE = 'rr_session';

/**
 * The session-cookie part of the environment. Read only when the `auth` module is activated (like
 * DATABASE_URL and REDIS_URL): the API start-up and /api/health do not depend on it.
 *
 * - `RIFTROOM_SESSION_COOKIE_SECURE` — `true` (default): `__Host-rr_session` with `Secure`. `false` is the local
 *   development mode over plain http (`rr_session`, no `Secure`) and is refused when `NODE_ENV` is `production`.
 */
export const SessionCookieEnvSchema = z.object({
  RIFTROOM_SESSION_COOKIE_SECURE: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.enum(['true', 'false'], { error: SECURE_REQUIREMENT }).default('true'),
  ),
  NODE_ENV: z.string().optional(),
});

export interface SessionCookieConfig {
  readonly name: typeof SECURE_SESSION_COOKIE | typeof DEVELOPMENT_SESSION_COOKIE;
  readonly secure: boolean;
}

export function loadSessionCookieConfig(env: Readonly<Record<string, string | undefined>>): SessionCookieConfig {
  const result = SessionCookieEnvSchema.safeParse(env);
  if (!result.success) throw new ApiConfigError([{ key: 'RIFTROOM_SESSION_COOKIE_SECURE', requirement: SECURE_REQUIREMENT }]);
  const secure = result.data.RIFTROOM_SESSION_COOKIE_SECURE === 'true';
  if (!secure && result.data.NODE_ENV === 'production') {
    throw new ApiConfigError([{ key: 'RIFTROOM_SESSION_COOKIE_SECURE', requirement: PRODUCTION_REQUIREMENT }]);
  }
  return Object.freeze(secure ? { name: SECURE_SESSION_COOKIE, secure } : { name: DEVELOPMENT_SESSION_COOKIE, secure });
}
