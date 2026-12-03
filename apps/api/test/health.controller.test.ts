import { HealthResponseSchema, type ReadinessResponse } from '@riftroom/contracts';
import { describe, expect, it } from 'vitest';
import { HealthController } from '../src/platform/health/health.controller.js';
import type { ReadinessService } from '../src/platform/health/readiness.service.js';

function controllerReporting(result: ReadinessResponse): HealthController {
  return new HealthController({ check: async () => result } as unknown as ReadinessService);
}

function recordingResponse() {
  const codes: number[] = [];
  return { codes, response: { status: (code: number) => codes.push(code) } };
}

describe('HealthController', () => {
  it('reports the API as ok, matching the shared contract', () => {
    const response = controllerReporting({ status: 'ready', service: 'riftroom-api', checks: { postgres: 'up', redis: 'up' } }).check();

    expect(response).toEqual({ status: 'ok', service: 'riftroom-api' });
    expect(HealthResponseSchema.safeParse(response).success).toBe(true);
  });

  it('answers readiness with 200 when ready', async () => {
    const result = { status: 'ready', service: 'riftroom-api', checks: { postgres: 'up', redis: 'up' } } as const;
    const { codes, response } = recordingResponse();

    await expect(controllerReporting(result).ready(response)).resolves.toEqual(result);
    expect(codes).toEqual([200]);
  });

  it('answers readiness with 503 when not ready', async () => {
    const result = { status: 'not_ready', service: 'riftroom-api', checks: { postgres: 'up', redis: 'down' } } as const;
    const { codes, response } = recordingResponse();

    await expect(controllerReporting(result).ready(response)).resolves.toEqual(result);
    expect(codes).toEqual([503]);
  });
});
