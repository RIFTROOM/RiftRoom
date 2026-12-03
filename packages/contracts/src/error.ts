import { z } from 'zod';

/**
 * Machine-readable error codes of the RIFTROOM API. Clients branch on the code, never on the message.
 * Platform-level codes only (Stage 5.4): business modules add their own codes with their endpoints.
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
