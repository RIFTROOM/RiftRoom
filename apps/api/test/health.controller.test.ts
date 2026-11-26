import { HealthResponseSchema } from '@riftroom/contracts';
import { describe, expect, it } from 'vitest';
import { HealthController } from '../src/platform/health/health.controller.js';

describe('HealthController', () => {
  it('reports the API as ok, matching the shared contract', () => {
    const response = new HealthController().check();

    expect(response).toEqual({ status: 'ok', service: 'riftroom-api' });
    expect(HealthResponseSchema.safeParse(response).success).toBe(true);
  });
});
