import { type ArgumentsHost, BadRequestException, ConflictException, HttpStatus } from '@nestjs/common';
import { ErrorCodeSchema } from '@riftroom/contracts';
import { describe, expect, it } from 'vitest';
import { ApiErrorException } from '../src/platform/http/api-error.exception.js';
import { ApiExceptionFilter, errorCodeFor } from '../src/platform/http/api-exception.filter.js';
import { ERRORS } from '../src/platform/http/error-codes.js';
import { createApiLogger } from '../src/platform/observability/logger.js';

function answer(exception: unknown) {
  const headers = new Map<string, string>();
  const result: { status?: number; body?: unknown } = {};
  const response = {
    headersSent: false,
    status(code: number) {
      result.status = code;
      return this;
    },
    setHeader: (name: string, value: string) => headers.set(name, value),
    json: (body: unknown) => (result.body = body),
    end: () => undefined,
  };
  const host = { switchToHttp: () => ({ getResponse: () => response }) } as unknown as ArgumentsHost;
  new ApiExceptionFilter(createApiLogger({ write: () => undefined })).catch(exception, host);
  return { ...result, headers };
}

describe('error codes (Stage 6.3)', () => {
  it('every contract code has a status and a fixed message', () => {
    expect(Object.keys(ERRORS).toSorted()).toEqual([...ErrorCodeSchema.options].toSorted());
  });

  it('a bare status still maps to the platform code — never to a module code of the same status', () => {
    expect(errorCodeFor(400)).toBe('BAD_REQUEST');
    expect(errorCodeFor(409)).toBe('CONFLICT');
    expect(answer(new BadRequestException('INVALID_EMAIL')).body).toEqual({ error: { code: 'BAD_REQUEST', message: 'The request is invalid.' } });
    expect(answer(new ConflictException()).body).toEqual({ error: { code: 'CONFLICT', message: 'The request conflicts with the current state.' } });
  });

  it('ApiErrorException answers with its code, the code status and fixed message, no-store', () => {
    const handle = answer(new ApiErrorException('HANDLE_TAKEN'));
    expect(handle.status).toBe(HttpStatus.CONFLICT);
    expect(handle.body).toEqual({ error: { code: 'HANDLE_TAKEN', message: 'The handle is taken.' } });
    expect(handle.headers.get('Cache-Control')).toBe('no-store');
    expect(handle.headers.has('Retry-After')).toBe(false);
    expect(answer(new ApiErrorException('INVALID_EMAIL')).status).toBe(400);
  });

  it('RATE_LIMITED carries Retry-After in whole seconds, at least 1', () => {
    expect(answer(new ApiErrorException('RATE_LIMITED', 3599.2)).headers.get('Retry-After')).toBe('3600');
    expect(answer(new ApiErrorException('RATE_LIMITED', 0)).headers.get('Retry-After')).toBe('1');
  });
});
