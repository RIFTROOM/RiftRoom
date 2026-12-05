import { describe, expect, it } from 'vitest';
import { ApiErrorSchema, ErrorCodeSchema } from '../src/index.js';

describe('ApiErrorSchema', () => {
  it('accepts an error with a known code and a message', () => {
    expect(ApiErrorSchema.parse({ error: { code: 'NOT_FOUND', message: 'Not found' } })).toEqual({
      error: { code: 'NOT_FOUND', message: 'Not found' },
    });
  });

  it('rejects unknown codes', () => {
    expect(ApiErrorSchema.safeParse({ error: { code: 'TEAPOT', message: 'x' } }).success).toBe(false);
  });

  it('rejects extra fields — no stack, status, path or details leak through the contract', () => {
    expect(ApiErrorSchema.safeParse({ error: { code: 'INTERNAL', message: 'x', stack: 'at …' } }).success).toBe(false);
    expect(ApiErrorSchema.safeParse({ error: { code: 'INTERNAL', message: 'x' }, statusCode: 500 }).success).toBe(false);
  });

  it('lists the platform and authentication codes', () => {
    expect(ErrorCodeSchema.options).toEqual([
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
      'INVALID_EMAIL',
      'INVALID_HANDLE',
      'INVALID_DISPLAY_NAME',
      'INVALID_PASSWORD',
      'PASSWORD_TOO_COMMON',
      'HANDLE_TAKEN',
      'INVALID_VERIFICATION_TOKEN',
      'INVALID_CREDENTIALS',
      'INVALID_RESET_TOKEN',
    ]);
  });
});
