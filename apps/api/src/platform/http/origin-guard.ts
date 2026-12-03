import type { IncomingMessage, ServerResponse } from 'node:http';
import { ForbiddenException } from '@nestjs/common';

/** Methods that must not change state: never checked. Everything else is. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection for state-changing requests (ARCHITECTURE §11, SECURITY §4), before any body is read:
 * - with an `Origin` header, it must be exactly one of the allowlisted origins (`RIFTROOM_ALLOWED_ORIGINS`);
 *   `null`, several values or any other origin is rejected;
 * - without `Origin`, the fallback is `Sec-Fetch-Site: same-origin`;
 * - a request with neither header is rejected.
 *
 * A rejection is a 403 `FORBIDDEN` ApiError from the global filter; GET / HEAD / OPTIONS pass untouched.
 */
export function originGuard(allowedOrigins: readonly string[]) {
  const allowed = new Set(allowedOrigins);
  return (request: IncomingMessage, _response: ServerResponse, next: (error?: unknown) => void): void => {
    if (SAFE_METHODS.has(request.method ?? '')) {
      next();
      return;
    }
    const { origin } = request.headers;
    const trusted = origin === undefined ? request.headers['sec-fetch-site'] === 'same-origin' : allowed.has(origin);
    next(trusted ? undefined : new ForbiddenException());
  };
}
