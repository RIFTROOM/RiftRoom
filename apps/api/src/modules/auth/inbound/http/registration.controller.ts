import { Body, Controller, Header, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import {
  RegisterRequestSchema,
  ResendVerificationRequestSchema,
  VerifyEmailRequestSchema,
  type AcceptedResponse,
  type ErrorCode,
  type VerifyEmailResponse,
} from '@riftroom/contracts';
import type { z } from 'zod';
import { ApiErrorException } from '../../../../platform/http/api-error.exception.js';
import { JsonBodyGuard } from '../../../../platform/http/json-body.guard.js';
import { PasswordHasherBusyError } from '../../application/ports/password-hasher.port.js';
import { AccountFieldInvalidError, AccountHandleTakenError, type AccountField } from '../../application/ports/user-directory.port.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from '../../application/registration-errors.js';
import { RegistrationService } from '../../application/registration.service.js';
import { PasswordTooCommonError } from '../../domain/chosen-password.js';
import { InvalidEmailTokenError } from '../../domain/email-token.js';
import { InvalidPasswordError } from '../../domain/password.js';

/** The part of the Express request the controller reads: the peer address (no proxy is trusted yet). */
interface ClientRequest {
  readonly ip?: string | undefined;
  readonly socket: { readonly remoteAddress?: string | undefined };
}

const ACCEPTED: AcceptedResponse = Object.freeze({ status: 'accepted' });
const VERIFIED: VerifyEmailResponse = Object.freeze({ status: 'verified' });

const FIELD_CODES: Readonly<Record<AccountField, ErrorCode>> = {
  email: 'INVALID_EMAIL',
  handle: 'INVALID_HANDLE',
  displayName: 'INVALID_DISPLAY_NAME',
};

/**
 * Registration and e-mail verification (Stage 6.3: AUTH-1, AUTH-2), docs/implementation/AUTH_REGISTRATION.md.
 * JSON bodies only (415 otherwise), validated by the shared contracts (strict: unknown fields are 400). Answers carry
 * no account data and `Cache-Control: no-store`; errors are ApiError with a fixed message per code.
 *
 * - POST /api/auth/register → 202 `{status:"accepted"}` — also when the address already has an account.
 * - POST /api/auth/email/resend → 202 `{status:"accepted"}` — whatever account the address has, or none.
 * - POST /api/auth/email/verify → 200 `{status:"verified"}` — also for a token used before.
 */
@Controller('auth')
@UseGuards(JsonBodyGuard)
export class RegistrationController {
  constructor(@Inject(RegistrationService) private readonly registration: RegistrationService) {}

  @Post('register')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  async register(@Body() body: unknown, @Req() request: ClientRequest): Promise<AcceptedResponse> {
    const input = parsed(RegisterRequestSchema, body);
    await answered(() => this.registration.register(input, clientAddress(request)));
    return ACCEPTED;
  }

  @Post('email/resend')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  async resend(@Body() body: unknown, @Req() request: ClientRequest): Promise<AcceptedResponse> {
    const { email } = parsed(ResendVerificationRequestSchema, body);
    await answered(() => this.registration.resendVerification(email, clientAddress(request)));
    return ACCEPTED;
  }

  @Post('email/verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async verify(@Body() body: unknown, @Req() request: ClientRequest): Promise<VerifyEmailResponse> {
    const { token } = parsed(VerifyEmailRequestSchema, body);
    await answered(() => this.registration.verifyEmail(token, clientAddress(request)));
    return VERIFIED;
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
  if (error instanceof RateLimitUnavailableError || error instanceof PasswordHasherBusyError) return new ApiErrorException('SERVICE_UNAVAILABLE');
  if (error instanceof AccountFieldInvalidError) return new ApiErrorException(FIELD_CODES[error.field]);
  if (error instanceof InvalidPasswordError) return new ApiErrorException('INVALID_PASSWORD');
  if (error instanceof PasswordTooCommonError) return new ApiErrorException('PASSWORD_TOO_COMMON');
  if (error instanceof AccountHandleTakenError) return new ApiErrorException('HANDLE_TAKEN');
  if (error instanceof InvalidEmailTokenError) return new ApiErrorException('INVALID_VERIFICATION_TOKEN');
  return error;
}
