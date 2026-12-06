import { Body, Controller, Header, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import {
  ForgotPasswordRequestSchema,
  ResetPasswordRequestSchema,
  type AcceptedResponse,
  type PasswordResetResponse,
} from '@riftroom/contracts';
import type { z } from 'zod';
import { ApiErrorException } from '../../../../platform/http/api-error.exception.js';
import { JsonBodyGuard } from '../../../../platform/http/json-body.guard.js';
import { PasswordResetService } from '../../application/password-reset.service.js';
import { InvalidResetTokenError, PasswordResetUnavailableError } from '../../application/password-reset-errors.js';
import { PasswordHasherBusyError } from '../../application/ports/password-hasher.port.js';
import { AccountFieldInvalidError } from '../../application/ports/user-directory.port.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from '../../application/registration-errors.js';
import { PasswordTooCommonError } from '../../domain/chosen-password.js';
import { InvalidPasswordError } from '../../domain/password.js';

/** The part of the Express request the controller reads: the peer address (no proxy is trusted yet). */
interface ClientRequest {
  readonly ip?: string | undefined;
  readonly socket: { readonly remoteAddress?: string | undefined };
}

const ACCEPTED: AcceptedResponse = Object.freeze({ status: 'accepted' });
const RESET: PasswordResetResponse = Object.freeze({ status: 'password_reset' });

/**
 * Password reset (Stage 6.5, AUTH-5), docs/implementation/AUTH_PASSWORD_RESET.md. POST with JSON bodies only (415
 * otherwise; nothing here changes state on GET), strict contracts (unknown fields are 400), `Cache-Control: no-store`,
 * no account data, no cookie — a reset signs nobody in.
 *
 * - POST /api/auth/password/forgot → 202 `{status:"accepted"}` — whatever account the address has, or none.
 * - POST /api/auth/password/reset → 200 `{status:"password_reset"}`; every session of the account has ended.
 */
@Controller('auth/password')
@UseGuards(JsonBodyGuard)
export class PasswordResetController {
  constructor(@Inject(PasswordResetService) private readonly passwordReset: PasswordResetService) {}

  @Post('forgot')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  async forgot(@Body() body: unknown, @Req() request: ClientRequest): Promise<AcceptedResponse> {
    const { email } = parsed(ForgotPasswordRequestSchema, body);
    await answered(() => this.passwordReset.requestReset(email, clientAddress(request)));
    return ACCEPTED;
  }

  @Post('reset')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async reset(@Body() body: unknown, @Req() request: ClientRequest): Promise<PasswordResetResponse> {
    const { token, password } = parsed(ResetPasswordRequestSchema, body);
    await answered(() => this.passwordReset.resetPassword(token, password, clientAddress(request)));
    return RESET;
  }
}

function parsed<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body);
  // The Zod issues are not passed on: they could echo the input.
  if (!result.success) throw new ApiErrorException('BAD_REQUEST');
  return result.data;
}

/** The peer address — the socket's, since no reverse proxy is trusted yet (trust proxy comes with deployment). */
function clientAddress(request: ClientRequest): string {
  return request.ip ?? request.socket.remoteAddress ?? 'unknown';
}

/** Runs a use case and turns its known errors into ApiError answers; anything else stays an unexpected error. */
async function answered(useCase: () => Promise<void>): Promise<void> {
  try {
    await useCase();
  } catch (error) {
    throw toApiError(error);
  }
}

function toApiError(error: unknown): unknown {
  if (error instanceof RequestRateLimitedError) return new ApiErrorException('RATE_LIMITED', error.retryAfterSeconds);
  if (error instanceof RateLimitUnavailableError || error instanceof PasswordHasherBusyError || error instanceof PasswordResetUnavailableError) {
    return new ApiErrorException('SERVICE_UNAVAILABLE');
  }
  if (error instanceof AccountFieldInvalidError) return new ApiErrorException('INVALID_EMAIL');
  if (error instanceof InvalidPasswordError) return new ApiErrorException('INVALID_PASSWORD');
  if (error instanceof PasswordTooCommonError) return new ApiErrorException('PASSWORD_TOO_COMMON');
  if (error instanceof InvalidResetTokenError) return new ApiErrorException('INVALID_RESET_TOKEN');
  return error;
}
