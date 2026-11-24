import { describe, expect, it } from 'vitest';
import { API_SERVICE_NAME, HealthResponseSchema } from '../src/index.js';

describe('HealthResponseSchema', () => {
  it('accepts the response the API is expected to send', () => {
    expect(HealthResponseSchema.parse({ status: 'ok', service: API_SERVICE_NAME })).toEqual({
      status: 'ok',
      service: 'riftroom-api',
    });
  });

  it('rejects a non-ok status', () => {
    expect(HealthResponseSchema.safeParse({ status: 'degraded', service: API_SERVICE_NAME }).success).toBe(false);
  });

  it('rejects a response from another service', () => {
    expect(HealthResponseSchema.safeParse({ status: 'ok', service: 'other-api' }).success).toBe(false);
  });

  it('rejects unknown fields so contract changes stay explicit', () => {
    expect(
      HealthResponseSchema.safeParse({ status: 'ok', service: API_SERVICE_NAME, uptime: 1 }).success,
    ).toBe(false);
  });
});
