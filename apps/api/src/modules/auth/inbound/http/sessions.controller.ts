import { Body, Controller, Get, Header, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import {
  RevokeOtherSessionsRequestSchema,
  RevokeSessionRequestSchema,
  type RevokeOtherSessionsResponse,
  type SessionListResponse,
} from '@riftroom/contracts';
import { ApiErrorException } from '../../../../platform/http/api-error.exception.js';
import { JsonBodyGuard } from '../../../../platform/http/json-body.guard.js';
import { CurrentUser } from '../../../../platform/http/session/current-user.decorator.js';
import { SessionGuard } from '../../../../platform/http/session/session.guard.js';
import type { AuthenticatedSession } from '../../../../shared/session-validator.js';
import {
  CurrentSessionRevokeError,
  SessionManagementService,
  SessionStoreUnavailableError,
} from '../../application/session-management.service.js';

/**
 * Session management (Stage 6.6, AUTH-6), docs/implementation/AUTH_SESSIONS.md. Every route needs a valid session of
 * an active, verified account (SessionGuard over the SessionValidator — 401 otherwise, also for an unverified one, whose
 * sign-out stays POST /api/auth/logout). Answers carry `Cache-Control: no-store`; the POST routes take JSON only and
 * pass the platform's Origin check.
 *
 * - GET /api/auth/sessions → 200 SessionListResponse.
 * - POST /api/auth/sessions/revoke {sessionId} → 204 for any other id (own, foreign, unknown or already ended alike);
 *   400 BAD_REQUEST for the current session's id, with nothing changed and no cookie touched — the current session
 *   ends through POST /api/auth/logout, which a retry after a 503 can still reach.
 * - POST /api/auth/sessions/revoke-others {} → 200 {revoked}; the current session stays.
 */
@Controller('auth/sessions')
@UseGuards(SessionGuard)
export class SessionsController {
  constructor(@Inject(SessionManagementService) private readonly management: SessionManagementService) {}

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
  async revoke(@Body() body: unknown, @CurrentUser() caller: AuthenticatedSession): Promise<void> {
    const parsed = RevokeSessionRequestSchema.safeParse(body);
    if (!parsed.success) throw new ApiErrorException('BAD_REQUEST');
    await answered(() => this.management.revoke(caller, parsed.data.sessionId));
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
    if (error instanceof CurrentSessionRevokeError) throw new ApiErrorException('BAD_REQUEST');
    throw error;
  }
}
