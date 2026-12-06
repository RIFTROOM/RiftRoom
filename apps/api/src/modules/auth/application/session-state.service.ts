import { Inject, Injectable } from '@nestjs/common';
import { USER_DIRECTORY, type UserDirectory } from './ports/user-directory.port.js';
import { SessionStoreUnavailableError } from './session-management.service.js';
import { SessionsService } from './sessions.service.js';

/** The state of a session cookie, decided here only (Stage 6.7): the web app never infers it. */
export type SessionState =
  | { readonly status: 'anonymous' }
  | { readonly status: 'verification_required' }
  | { readonly status: 'authenticated'; readonly user: { readonly id: string; readonly handle: string; readonly displayName: string } };

const ANONYMOUS: SessionState = Object.freeze({ status: 'anonymous' });
const VERIFICATION_REQUIRED: SessionState = Object.freeze({ status: 'verification_required' });

/**
 * Reads who a session token belongs to — for the web app's restore, refresh and route guards
 * (docs/implementation/WEB_AUTH.md). Read-only: SessionsService.inspect neither touches nor caches the session.
 *
 * - no token, an unknown, revoked or expired session, or an account that is not active (suspended, gone) →
 *   `anonymous` — one answer, so nothing tells these apart;
 * - an active account whose e-mail address is not verified → `verification_required`, with nothing about it;
 * - an active, verified account → `authenticated` with its public profile (id, handle, display name) only.
 *
 * Any store failure → SessionStoreUnavailableError (503): a failure is never reported as `anonymous`.
 */
@Injectable()
export class SessionStateService {
  constructor(
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
  ) {}

  async read(token: string | null): Promise<SessionState> {
    if (token === null) return ANONYMOUS;
    try {
      const session = await this.sessions.inspect(token);
      if (session === null) return ANONYMOUS;
      const account = await this.users.findById(session.userId);
      if (account === null || account.standing !== 'active') return ANONYMOUS;
      if (!account.emailVerified) return VERIFICATION_REQUIRED;
      const profile = await this.users.findProfile(session.userId);
      if (profile === null) return ANONYMOUS;
      return { status: 'authenticated', user: { id: session.userId, handle: profile.handle, displayName: profile.displayName } };
    } catch {
      throw new SessionStoreUnavailableError();
    }
  }
}
