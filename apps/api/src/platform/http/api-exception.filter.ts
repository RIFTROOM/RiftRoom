import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { ApiError, ErrorCode } from '@riftroom/contracts';
import type { Logger } from 'pino';

/** HTTP status and fixed client message of each code. */
const ERRORS: Readonly<Record<ErrorCode, { readonly status: number; readonly message: string }>> = {
  BAD_REQUEST: { status: HttpStatus.BAD_REQUEST, message: 'The request is invalid.' },
  UNAUTHENTICATED: { status: HttpStatus.UNAUTHORIZED, message: 'Authentication is required.' },
  FORBIDDEN: { status: HttpStatus.FORBIDDEN, message: 'The request is not allowed.' },
  NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'The resource was not found.' },
  CONFLICT: { status: HttpStatus.CONFLICT, message: 'The request conflicts with the current state.' },
  PAYLOAD_TOO_LARGE: { status: HttpStatus.PAYLOAD_TOO_LARGE, message: 'The request body is too large.' },
  UNSUPPORTED_MEDIA_TYPE: { status: HttpStatus.UNSUPPORTED_MEDIA_TYPE, message: 'The request body format is not supported.' },
  RATE_LIMITED: { status: HttpStatus.TOO_MANY_REQUESTS, message: 'Too many requests. Try again later.' },
  INTERNAL: { status: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Something went wrong.' },
  SERVICE_UNAVAILABLE: { status: HttpStatus.SERVICE_UNAVAILABLE, message: 'The service is temporarily unavailable.' },
};

const CODE_BY_STATUS: ReadonlyMap<number, ErrorCode> = new Map(
  (Object.entries(ERRORS) as [ErrorCode, { status: number }][]).map(([code, { status }]) => [status, code]),
);

/** The code for an HTTP status: known statuses map 1:1, any other 4xx is BAD_REQUEST, anything else INTERNAL. */
export function errorCodeFor(status: number): ErrorCode {
  return CODE_BY_STATUS.get(status) ?? (status >= 400 && status < 500 ? 'BAD_REQUEST' : 'INTERNAL');
}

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
    const code = errorCodeFor(status);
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
    response.status(ERRORS[code].status).json(body);
  }
}
