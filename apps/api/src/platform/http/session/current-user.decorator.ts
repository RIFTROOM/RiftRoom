import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedSession } from '../../../shared/session-validator.js';
import { sessionOf } from './session.guard.js';

/** A handler asked for @CurrentUser() without SessionGuard in front of it: a programming error. */
export class MissingSessionGuardError extends Error {
  override readonly name = 'MissingSessionGuardError';

  constructor() {
    super('@CurrentUser() needs @UseGuards(SessionGuard) on the route');
  }
}

/**
 * The authenticated caller of a route guarded by SessionGuard: `{ userId, sessionId }`. Throws (→ 500) when the
 * guard is missing, rather than letting a handler run without a user.
 */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): AuthenticatedSession => {
  const session = sessionOf(context.switchToHttp().getRequest<object>());
  if (session === undefined) throw new MissingSessionGuardError();
  return session;
});
