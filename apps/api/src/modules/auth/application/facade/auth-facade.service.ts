import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedSession } from '../../../../shared/session-validator.js';
import { SessionsService } from '../sessions.service.js';
import type { AuthFacade } from './auth.facade.js';

/** The implementation of AuthFacade — and of the platform's SessionValidator port. */
@Injectable()
export class AuthFacadeService implements AuthFacade {
  constructor(@Inject(SessionsService) private readonly sessions: SessionsService) {}

  validate(token: string): Promise<AuthenticatedSession | null> {
    return this.sessions.validate(token);
  }

  revokeUserSessions(userId: string, options: { readonly exceptSessionId?: string } = {}): Promise<number> {
    return this.sessions.revokeUserSessions(userId, options);
  }
}
