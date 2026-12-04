import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { SESSION_VALIDATOR, type AuthenticatedSession, type SessionValidator } from '../../../shared/session-validator.js';
import type { SessionCookieConfig } from '../../config/session-cookie-config.js';
import { readSessionToken } from './session-cookie.js';

/** Nest token of the session cookie configuration (provided by SessionCookieModule). */
export const SESSION_COOKIE_CONFIG = Symbol('SessionCookieConfig');

/** The session of each authenticated request; WeakMap — nothing is added to the request object itself. */
const sessions = new WeakMap<object, AuthenticatedSession>();

/** The session SessionGuard attached to this request, if any. */
export function sessionOf(request: object): AuthenticatedSession | undefined {
  return sessions.get(request);
}

/**
 * Route guard (`@UseGuards(SessionGuard)`): lets a request through only with a valid session cookie, checked by
 * the SessionValidator port (implemented by `auth`). Not global — health checks and the demo stay public; a
 * controller opts in.
 *
 * - No, malformed, unknown, expired or revoked session → 401 `UNAUTHENTICATED` (ApiError, same answer for all).
 * - The validator cannot decide (database unreachable) → 503 `SERVICE_UNAVAILABLE`: fail closed, never let in.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(SESSION_VALIDATOR) private readonly validator: SessionValidator,
    @Inject(SESSION_COOKIE_CONFIG) private readonly cookie: SessionCookieConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const token = readSessionToken(request.headers.cookie, this.cookie);
    if (token === null) throw new UnauthorizedException();
    const session = await this.validator.validate(token).catch(() => {
      // The cause is not attached: nothing of it is needed, and it must not reach a log.
      throw new ServiceUnavailableException();
    });
    if (session === null) throw new UnauthorizedException();
    sessions.set(request, session);
    return true;
  }
}
