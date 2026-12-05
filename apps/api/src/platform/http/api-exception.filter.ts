import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { ApiError } from '@riftroom/contracts';
import type { Logger } from 'pino';
import { ApiErrorException } from './api-error.exception.js';
import { ERRORS, errorCodeFor } from './error-codes.js';

export { errorCodeFor } from './error-codes.js';

/**
 * The log record of an error answered with 500, and its only variable field: a finite, static category
 * decided by `instanceof` alone. Nothing of the exception itself is read — no name, message, stack, cause
 * or own fields: all of them are free-form strings that may carry data (policy of platform/observability).
 */
export const UNHANDLED_ERROR_EVENT = 'http.unhandled_error';
export const UNHANDLED_ERROR_MESSAGE = 'Request failed with an unhandled error';
export type UnhandledErrorCategory = 'http_exception' | 'unexpected';

/** The part of the HTTP response the filter writes (the Express response, structurally). */
interface JsonResponse {
  readonly headersSent: boolean;
  status(code: number): this;
  setHeader(name: string, value: string): unknown;
  json(body: unknown): unknown;
  end(): unknown;
}

/**
 * The one way the API answers an error (ARCHITECTURE §5.4 `platform/http`): every exception — a Nest
 * HttpException, a body-parser error (Nest maps it to one), the 404 of an unknown route, the Origin guard,
 * or an unexpected error — becomes `{ error: { code, message } }` (ApiError in @riftroom/contracts).
 *
 * The client never sees the exception's own message, stack, cause, path or input: the message is fixed
 * per code. Unknown errors become 500 INTERNAL and are logged as one fixed record — event, code and a
 * static category, nothing read from the exception; the request record of platform/observability
 * carries the status.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<JsonResponse>();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    // An ApiErrorException names its code; any other exception gets the platform code of its status.
    const code = exception instanceof ApiErrorException ? exception.code : errorCodeFor(status);
    if (code === 'INTERNAL') {
      const category: UnhandledErrorCategory = exception instanceof HttpException ? 'http_exception' : 'unexpected';
      this.logger.error({ event: UNHANDLED_ERROR_EVENT, code, category }, UNHANDLED_ERROR_MESSAGE);
    }
    if (response.headersSent) {
      // A streamed response broke half-way: nothing valid can be sent any more.
      response.end();
      return;
    }
    const body: ApiError = { error: { code, message: ERRORS[code].message } };
    response.setHeader('Cache-Control', 'no-store');
    if (exception instanceof ApiErrorException && exception.retryAfterSeconds !== undefined) {
      response.setHeader('Retry-After', String(Math.max(1, Math.ceil(exception.retryAfterSeconds))));
    }
    response.status(ERRORS[code].status).json(body);
  }
}
