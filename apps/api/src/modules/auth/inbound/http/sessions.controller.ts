import { Body, Controller, Get, Header, HttpCode, Inject, Post, Res, UseGuards } from '@nestjs/common';
import {
  RevokeOtherSessionsRequestSchema,
  RevokeSessionRequestSchema,
  type RevokeOtherSessionsResponse,
  type SessionListResponse,
} from '@riftroom/contracts';
import type { SessionCookieConfig } from '../../../../platform/config/session-cookie-config.js';
import { ApiErrorException } from '../../../../platform/http/api-error.exception.js';
import { JsonBodyGuard } from '../../../../platform/http/json-body.guard.js';
import { CurrentUser } from '../../../../platform/http/session/current-user.decorator.js';
import { clearedSessionCookieHeader } from '../../../../platform/http/session/session-cookie.js';
import { SESSION_COOKIE_CONFIG, SessionGuard } from '../../../../platform/http/session/session.guard.js';
import type { AuthenticatedSession } from '../../../../shared/session-validator.js';
import { SessionManagementService, SessionStoreUnavailableError } from '../../application/session-management.service.js';

interface CookieResponse {
  setHeader(name: 'Set-Cookie', value: string): unknown;
}

/**
 * Session management (Stage 6.6, AUTH-6), docs/implementation/AUTH_SESSIONS.md. Every route needs a valid session of
 * an active, verified account (SessionGuard over the SessionValidator — 401 otherwise, also for an unverified one, whose
 * sign-out stays POST /api/auth/logout). Answers carry `Cache-Control: no-store`; the POST routes take JSON only and
 * pass the platform's Origin check.
 *
 * - GET /api/auth/sessions → 200 SessionListResponse.
 * - POST /api/auth/sessions/revoke {sessionId} → 204 for any id; for the current session the cookie is cleared too.
 * - POST /api/auth/sessions/revoke-others {} → 200 {revoked}; the current session stays.
 */
@Controller('auth/sessions')
@UseGuards(SessionGuard)
export class SessionsController {
  constructor(
    @Inject(SessionManagementService) private readonly management: SessionManagementService,
    @Inject(SESSION_COOKIE_CONFIG) private readonly cookie: SessionCookieConfig,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@CurrentUser() caller: AuthenticatedSession): Promise<SessionListResponse> {
    const { sessions, truncated } = await answered(() => this.management.list(caller));
    return {
      sessions: sessions.map(({ id, current, createdAt, lastSeenAt, device }) => ({
        id,
        current,
        createdAt: createdAt.toISOString(),
        lastSeenAt: lastSeenAt.toISOString(),
        device: { kind: device.kind, os: device.os, browser: device.browser },
      })),
      truncated,
    };
  }

  @Post('revoke')
  @UseGuards(JsonBodyGuard)
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async revoke(@Body() body: unknown, @CurrentUser() caller: AuthenticatedSession, @Res({ passthrough: true }) response: CookieResponse): Promise<void> {
    const parsed = RevokeSessionRequestSchema.safeParse(body);
    if (!parsed.success) throw new ApiErrorException('BAD_REQUEST');
    const { endedCurrent } = await answered(() => this.management.revoke(caller, parsed.data.sessionId));
    // As at sign-out: the cookie is cleared only after the revocation is stored, never on a failure.
    if (endedCurrent) response.setHeader('Set-Cookie', clearedSessionCookieHeader(this.cookie));
  }

  @Post('revoke-others')
  @UseGuards(JsonBodyGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async revokeOthers(@Body() body: unknown, @CurrentUser() caller: AuthenticatedSession): Promise<RevokeOtherSessionsResponse> {
    if (!RevokeOtherSessionsRequestSchema.safeParse(body).success) throw new ApiErrorException('BAD_REQUEST');
    return { revoked: await answered(() => this.management.revokeOthers(caller)) };
  }
}

async function answered<T>(useCase: () => Promise<T>): Promise<T> {
  try {
    return await useCase();
  } catch (error) {
    if (error instanceof SessionStoreUnavailableError) throw new ApiErrorException('SERVICE_UNAVAILABLE');
    throw error;
  }
}
