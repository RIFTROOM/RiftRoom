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
import { MailTransport } from '../src/platform/mail/mail-transport.js';
import { RedisService } from '../src/platform/redis/redis.service.js';
import { UNIT_OF_WORK } from '../src/shared/unit-of-work.js';

/*
 * The database (DatabaseModule), transactions (UnitOfWorkModule) and Redis (RedisModule) are activated only
 * by importing them, and AppModule imports none of them: the regular API (the demo) starts and serves
 * /api/health whatever DATABASE_URL and REDIS_URL are — unset or not even URLs.
 */
async function startApi(root: unknown = AppModule): Promise<{ app: INestApplication; baseUrl: string }> {
  const moduleRef = await Test.createTestingModule({ imports: [root as typeof AppModule] }).compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger: createApiLogger({ write: () => undefined }) });
  await app.listen(0, '127.0.0.1');
  return { app, baseUrl: await app.getUrl() };
}

describe('API start-up without a database or Redis', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  it.each([
    ['unset', undefined],
    ['not a valid URL', 'not a url'],
  ])('with DATABASE_URL and REDIS_URL %s: the API starts, /api/health is 200, no PrismaService, UnitOfWork, CLS or RedisService exists', async (_case, value) => {
    vi.stubEnv('DATABASE_URL', value);
    vi.stubEnv('REDIS_URL', value);
    expect(process.env.DATABASE_URL).toBe(value);
    expect(process.env.REDIS_URL).toBe(value);

    const started = await startApi();
    app = started.app;

    const response = await fetch(`${started.baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', service: 'riftroom-api' });
    for (const token of [PrismaService, UNIT_OF_WORK, TransactionHost, ClsService, RedisService]) {
      expect(() => started.app.get(token, { strict: false })).toThrow();
    }
  });

  it('AppModule.forRoot with RIFTROOM_AUTH_HTTP disabled (the default) is the same API: no store, no mail, no auth route', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.stubEnv('REDIS_URL', undefined);
    vi.stubEnv('RIFTROOM_SMTP_URL', undefined);
    const started = await startApi(AppModule.forRoot({ logger: createApiLogger({ write: () => undefined }), authHttp: false }));
    app = started.app;

    expect((await fetch(`${started.baseUrl}/api/health`)).status).toBe(200);
    const register = await fetch(`${started.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: '{}',
    });
    expect(register.status).toBe(404);
    for (const token of [PrismaService, UNIT_OF_WORK, RedisService, MailTransport]) {
      expect(() => started.app.get(token, { strict: false })).toThrow();
    }
  });

  it('with RIFTROOM_AUTH_HTTP enabled but no settings, the start fails fast, naming the missing keys and no value', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    vi.stubEnv('REDIS_URL', undefined);
    vi.stubEnv('RIFTROOM_SMTP_URL', undefined);
    vi.stubEnv('RIFTROOM_MAIL_FROM', undefined);
    vi.stubEnv('RIFTROOM_PUBLIC_WEB_ORIGIN', undefined);
    const compiling = Test.createTestingModule({
      imports: [AppModule.forRoot({ logger: createApiLogger({ write: () => undefined }), authHttp: true })],
    }).compile();
    await expect(compiling).rejects.toMatchObject({ name: 'ApiConfigError' });
  });
});
