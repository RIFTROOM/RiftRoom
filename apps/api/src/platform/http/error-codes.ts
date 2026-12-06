import { HttpStatus } from '@nestjs/common';
import type { ErrorCode } from '@riftroom/contracts';

/** HTTP status and fixed client message of each code (ApiError in @riftroom/contracts). */
export const ERRORS: Readonly<Record<ErrorCode, { readonly status: number; readonly message: string }>> = {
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
  // Registration and e-mail verification (Stage 6.3). None of the messages tells whether an address has an account.
  INVALID_EMAIL: { status: HttpStatus.BAD_REQUEST, message: 'The e-mail address is invalid.' },
  INVALID_HANDLE: { status: HttpStatus.BAD_REQUEST, message: 'The handle is invalid.' },
  INVALID_DISPLAY_NAME: { status: HttpStatus.BAD_REQUEST, message: 'The display name is invalid.' },
  INVALID_PASSWORD: { status: HttpStatus.BAD_REQUEST, message: 'The password does not meet the requirements.' },
  PASSWORD_TOO_COMMON: { status: HttpStatus.BAD_REQUEST, message: 'The password is too common. Choose another one.' },
  HANDLE_TAKEN: { status: HttpStatus.CONFLICT, message: 'The handle is taken.' },
  INVALID_CREDENTIALS: { status: HttpStatus.UNAUTHORIZED, message: 'The e-mail or password is incorrect.' },
  INVALID_VERIFICATION_TOKEN: { status: HttpStatus.BAD_REQUEST, message: 'The link is invalid or has expired.' },
  // Password reset (Stage 6.5): the same text as a verification link — an unknown, used or expired link alike.
  INVALID_RESET_TOKEN: { status: HttpStatus.BAD_REQUEST, message: 'The link is invalid or has expired.' },
};

/** The status of each code. */
export const ERROR_STATUS: Readonly<Record<ErrorCode, number>> = Object.fromEntries(
  Object.entries(ERRORS).map(([code, { status }]) => [code, status]),
) as Record<ErrorCode, number>;

/**
 * Codes of the platform (Stage 5.4) — one per status. An exception that names only a status (a Nest
 * HttpException, a body-parser error, the 404 of an unknown route) gets one of these, never a module's code.
 */
const PLATFORM_CODES: readonly ErrorCode[] = [
  'BAD_REQUEST',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'RATE_LIMITED',
  'INTERNAL',
  'SERVICE_UNAVAILABLE',
];

const CODE_BY_STATUS: ReadonlyMap<number, ErrorCode> = new Map(PLATFORM_CODES.map((code) => [ERRORS[code].status, code]));

/** The code for an HTTP status: known statuses map 1:1, any other 4xx is BAD_REQUEST, anything else INTERNAL. */
export function errorCodeFor(status: number): ErrorCode {
  return CODE_BY_STATUS.get(status) ?? (status >= 400 && status < 500 ? 'BAD_REQUEST' : 'INTERNAL');
}
