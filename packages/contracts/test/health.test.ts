import { describe, expect, it } from 'vitest';
import { API_SERVICE_NAME, HealthResponseSchema, ReadinessResponseSchema } from '../src/index.js';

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

describe('ReadinessResponseSchema', () => {
  const up = { postgres: 'up', redis: 'up' } as const;

  it('accepts ready when every dependency is up', () => {
    expect(ReadinessResponseSchema.parse({ status: 'ready', service: API_SERVICE_NAME, checks: up })).toEqual({
      status: 'ready',
      service: 'riftroom-api',
      checks: { postgres: 'up', redis: 'up' },
    });
  });

  it.each([
    [{ postgres: 'down', redis: 'up' }],
    [{ postgres: 'up', redis: 'inactive' }],
    [{ postgres: 'inactive', redis: 'inactive' }],
  ])('accepts not_ready when a dependency is not up: %o', (checks) => {
    expect(ReadinessResponseSchema.safeParse({ status: 'not_ready', service: API_SERVICE_NAME, checks }).success).toBe(true);
  });

  it('rejects a status that contradicts the checks', () => {
    expect(ReadinessResponseSchema.safeParse({ status: 'ready', service: API_SERVICE_NAME, checks: { postgres: 'down', redis: 'up' } }).success).toBe(false);
    expect(ReadinessResponseSchema.safeParse({ status: 'not_ready', service: API_SERVICE_NAME, checks: up }).success).toBe(false);
  });

  it('rejects unknown states, unknown dependencies and extra fields (no error text, no addresses)', () => {
    const base = { status: 'not_ready', service: API_SERVICE_NAME };
    expect(ReadinessResponseSchema.safeParse({ ...base, checks: { postgres: 'connect ECONNREFUSED', redis: 'up' } }).success).toBe(false);
    expect(ReadinessResponseSchema.safeParse({ ...base, checks: { postgres: 'down', redis: 'up', mysql: 'up' } }).success).toBe(false);
    expect(ReadinessResponseSchema.safeParse({ ...base, checks: { postgres: 'down', redis: 'up' }, error: 'timeout' }).success).toBe(false);
  });
});
