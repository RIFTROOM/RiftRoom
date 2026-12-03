import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthResponseSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { createApiLogger } from '../src/platform/observability/logger.js';

describe('GET /api/health (HTTP)', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    // Request logs go to a discarding stream here; their JSON is checked in request-logging.http.test.ts.
    app = configureApp(moduleRef.createNestApplication(), { logger: createApiLogger({ write: () => undefined }) });
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('responds 200 with the health contract', async () => {
    const response = await fetch(`${baseUrl}/api/health`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/application\/json/);
    expect(HealthResponseSchema.parse(await response.json())).toEqual({ status: 'ok', service: 'riftroom-api' });
  });

  it('is served only under the /api prefix', async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(404);
  });
});
