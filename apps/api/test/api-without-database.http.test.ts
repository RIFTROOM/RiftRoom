import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TransactionHost } from '@nestjs-cls/transactional';
import { ClsService } from 'nestjs-cls';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import { createApiLogger } from '../src/platform/observability/logger.js';
import { UNIT_OF_WORK } from '../src/shared/unit-of-work.js';

/*
 * The database (DatabaseModule) and transactions (UnitOfWorkModule) are activated only by importing them,
 * and AppModule imports neither: the regular API (the demo) starts and serves /api/health whatever
 * DATABASE_URL is — unset or not even a URL.
 */
async function startApi(): Promise<{ app: INestApplication; baseUrl: string }> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger: createApiLogger({ write: () => undefined }) });
  await app.listen(0, '127.0.0.1');
  return { app, baseUrl: await app.getUrl() };
}

describe('API start-up without a database', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  it.each([
    ['unset', undefined],
    ['not a valid URL', 'not a database url'],
  ])('with DATABASE_URL %s: the API starts, /api/health is 200, no PrismaService, UnitOfWork or CLS exists', async (_case, value) => {
    vi.stubEnv('DATABASE_URL', value);
    expect(process.env.DATABASE_URL).toBe(value);

    const started = await startApi();
    app = started.app;

    const response = await fetch(`${started.baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', service: 'riftroom-api' });
    for (const token of [PrismaService, UNIT_OF_WORK, TransactionHost, ClsService]) {
      expect(() => started.app.get(token, { strict: false })).toThrow();
    }
  });
});
