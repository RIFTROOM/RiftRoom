import { Body, Controller, Header, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import { LoginRequestSchema, LogoutRequestSchema, type LoginResponse } from '@riftroom/contracts';
import { isIP } from 'node:net';
import type { SessionCookieConfig } from '../../../../platform/config/session-cookie-config.js';
import { ApiErrorException } from '../../../../platform/http/api-error.exception.js';
import { JsonBodyGuard } from '../../../../platform/http/json-body.guard.js';
import { clearedSessionCookieHeader, readSessionToken, sessionCookieHeader } from '../../../../platform/http/session/session-cookie.js';
import { SESSION_COOKIE_CONFIG } from '../../../../platform/http/session/session.guard.js';
import { LoginService } from '../../application/login.service.js';
import { PasswordHasherBusyError } from '../../application/ports/password-hasher.port.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from '../../application/registration-errors.js';

interface ClientRequest {
  readonly ip?: string;
  readonly socket: { readonly remoteAddress?: string };
  readonly headers: { readonly cookie?: string | string[]; readonly 'user-agent'?: string };
}

interface CookieResponse {
  setHeader(name: 'Set-Cookie', value: string): unknown;
}

@Controller('auth')
@UseGuards(JsonBodyGuard)
export class LoginController {
  constructor(
    @Inject(LoginService) private readonly loginService: LoginService,
    @Inject(SESSION_COOKIE_CONFIG) private readonly cookie: SessionCookieConfig,
  ) {}

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(@Body() body: unknown, @Req() request: ClientRequest, @Res({ passthrough: true }) response: CookieResponse): Promise<LoginResponse> {
    const parsed = LoginRequestSchema.safeParse(body);
    if (!parsed.success) throw new ApiErrorException('BAD_REQUEST');
    const peer = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    let result;
    try {
      result = await this.loginService.login(parsed.data.email, parsed.data.password, peer, {
        ip: isIP(peer) === 0 ? null : peer,
        userAgent: request.headers['user-agent'] ?? null,
      });
    } catch (error) {
      if (error instanceof RequestRateLimitedError) throw new ApiErrorException('RATE_LIMITED', error.retryAfterSeconds);
      if (error instanceof RateLimitUnavailableError || error instanceof PasswordHasherBusyError) {
        throw new ApiErrorException('SERVICE_UNAVAILABLE');
      }
      throw error;
    }
    if (result === null) throw new ApiErrorException('INVALID_CREDENTIALS');
    response.setHeader('Set-Cookie', sessionCookieHeader(result.session.token, result.session.expiresAt, this.cookie));
    return { status: result.emailVerified ? 'authenticated' : 'verification_required' };
  }

  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(@Body() body: unknown, @Req() request: ClientRequest, @Res({ passthrough: true }) response: CookieResponse): Promise<void> {
    if (!LogoutRequestSchema.safeParse(body).success) throw new ApiErrorException('BAD_REQUEST');
    const token = readSessionToken(request.headers.cookie, this.cookie);
    try {
      await this.loginService.logout(token);
    } catch {
      // Keep the browser's cookie for retry and never claim the session was revoked if a store failed.
      throw new ApiErrorException('SERVICE_UNAVAILABLE');
    }
    response.setHeader('Set-Cookie', clearedSessionCookieHeader(this.cookie));
  }
}
