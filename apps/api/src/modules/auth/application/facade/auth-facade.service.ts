import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedSession } from '../../../../shared/session-validator.js';
import { USER_DIRECTORY, type UserDirectory } from '../ports/user-directory.port.js';
import { SessionsService } from '../sessions.service.js';
import type { AuthFacade } from './auth.facade.js';

/** The implementation of AuthFacade — and of the platform's SessionValidator port. */
@Injectable()
export class AuthFacadeService implements AuthFacade {
  constructor(
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
  ) {}

  /** Only verified, active accounts can access guarded routes or authenticate a socket. */
  async validate(token: string): Promise<AuthenticatedSession | null> {
    const session = await this.sessions.validate(token);
    if (session === null) return null;
    const account = await this.users.findById(session.userId);
    return account?.standing === 'active' && account.emailVerified ? session : null;
  }

  revokeUserSessions(userId: string, options: { readonly exceptSessionId?: string } = {}): Promise<number> {
    return this.sessions.revokeUserSessions(userId, options);
  }
}
