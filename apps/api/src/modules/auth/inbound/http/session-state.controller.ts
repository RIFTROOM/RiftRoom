import { Controller, Get, Header, Inject, Req } from '@nestjs/common';
import type { SessionStateResponse } from '@riftroom/contracts';
import type { SessionCookieConfig } from '../../../../platform/config/session-cookie-config.js';
import { ApiErrorException } from '../../../../platform/http/api-error.exception.js';
import { readSessionToken } from '../../../../platform/http/session/session-cookie.js';
import { SESSION_COOKIE_CONFIG } from '../../../../platform/http/session/session.guard.js';
import { SessionStoreUnavailableError } from '../../application/session-management.service.js';
import { SessionStateService } from '../../application/session-state.service.js';

interface CookieRequest {
  readonly headers: { readonly cookie?: string | string[] };
}

/**
 * GET /api/auth/session (Stage 6.7) → 200 SessionStateResponse: `anonymous`, `verification_required` or
 * `authenticated` with the public profile only. Read-only and side-effect free: no guard (an anonymous or an
 * unverified caller gets its state, not a 401), no session touched, no `Set-Cookie` — not even for an invalid
 * cookie. `Cache-Control: no-store`. A store failure → 503 SERVICE_UNAVAILABLE, never `anonymous`.
 * docs/implementation/WEB_AUTH.md.
 */
@Controller('auth')
export class SessionStateController {
  constructor(
    @Inject(SessionStateService) private readonly state: SessionStateService,
    @Inject(SESSION_COOKIE_CONFIG) private readonly cookie: SessionCookieConfig,
  ) {}

  @Get('session')
  @Header('Cache-Control', 'no-store')
  async read(@Req() request: CookieRequest): Promise<SessionStateResponse> {
    try {
      const state = await this.state.read(readSessionToken(request.headers.cookie, this.cookie));
      return state.status === 'authenticated'
        ? { status: 'authenticated', user: { id: state.user.id, handle: state.user.handle, displayName: state.user.displayName } }
        : { status: state.status };
    } catch (error) {
      if (error instanceof SessionStoreUnavailableError) throw new ApiErrorException('SERVICE_UNAVAILABLE');
      throw error;
    }
  }
}
