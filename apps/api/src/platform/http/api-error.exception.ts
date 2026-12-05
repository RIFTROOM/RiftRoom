import { HttpException } from '@nestjs/common';
import type { ErrorCode } from '@riftroom/contracts';
import { ERROR_STATUS } from './error-codes.js';

/**
 * An error answer with a specific ErrorCode (Stage 6.3), for codes a status alone cannot express (INVALID_EMAIL and
 * BAD_REQUEST are both 400). ApiExceptionFilter answers it with that code and its fixed message — the exception
 * carries no text of its own. `retryAfterSeconds` becomes the Retry-After header (RATE_LIMITED).
 */
export class ApiErrorException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    readonly retryAfterSeconds?: number,
  ) {
    super(code, ERROR_STATUS[code]);
    this.name = 'ApiErrorException';
  }
}
