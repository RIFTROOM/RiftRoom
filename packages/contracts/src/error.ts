import { z } from 'zod';

/**
 * Machine-readable error codes of the RIFTROOM API. Clients branch on the code, never on the message.
 * Platform-level codes (Stage 5.4), then the codes business modules add with their endpoints.
 */
export const ErrorCodeSchema = z.enum([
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
  // Registration and e-mail verification (Stage 6.3). None of them tells whether an e-mail address has an account.
  'INVALID_EMAIL',
  'INVALID_HANDLE',
  'INVALID_DISPLAY_NAME',
  'INVALID_PASSWORD',
  'PASSWORD_TOO_COMMON',
  'HANDLE_TAKEN',
  'INVALID_VERIFICATION_TOKEN',
  'INVALID_CREDENTIALS',
  // Password reset (Stage 6.5): an unknown, used, superseded or expired reset link — one answer for all of them.
  'INVALID_RESET_TOKEN',
]);

export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

/**
 * Body of every API error response (any 4xx / 5xx the global filter answers). `message` is a fixed,
 * generic text per code — never an exception message, stack, path, query or input value.
 */
export const ApiErrorSchema = z
  .object({
    error: z
      .object({
        code: ErrorCodeSchema,
        message: z.string(),
      })
      .strict(),
  })
  .strict();

export type ApiError = z.infer<typeof ApiErrorSchema>;
