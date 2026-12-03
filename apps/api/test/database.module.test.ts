import 'reflect-metadata';
import { Inject, Injectable, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { ApiConfigError } from '../src/platform/config/api-config.js';
import { DatabaseModule } from '../src/platform/database/database.module.js';
import { DATABASE_ENV, PrismaService } from '../src/platform/database/prisma.service.js';
import { createApiLogger } from '../src/platform/observability/logger.js';
import { PinoNestLogger } from '../src/platform/observability/nest-logger.js';

const SECRET = 'DB-PASSWORD-MARKER-5d21';
// Nothing listens on port 1: if anything tried to connect at start-up, it would fail.
const UNREACHABLE_ENV = { DATABASE_URL: `postgresql://riftroom:${SECRET}@127.0.0.1:1/riftroom` };

/** Two independent consumers, standing in for two modules' infrastructure. */
@Injectable()
class FirstRepository {
  constructor(@Inject(PrismaService) readonly prisma: PrismaService) {}
}
@Injectable()
class SecondRepository {
  constructor(@Inject(PrismaService) readonly prisma: PrismaService) {}
}
@Module({ imports: [DatabaseModule], providers: [FirstRepository], exports: [FirstRepository] })
class FirstPersistenceModule {}
@Module({ imports: [DatabaseModule], providers: [SecondRepository], exports: [SecondRepository] })
class SecondPersistenceModule {}
@Module({ imports: [FirstPersistenceModule, SecondPersistenceModule] })
class TwoConsumersModule {}

function activate(env: Record<string, string | undefined>) {
  return Test.createTestingModule({ imports: [TwoConsumersModule] })
    .overrideProvider(DATABASE_ENV)
    .useValue(env)
    .compile();
}

async function activationError(env: Record<string, string | undefined>): Promise<unknown> {
  return activate(env).then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('DatabaseModule (Nest DI)', () => {
  it('gives every importing module the same PrismaService and Prisma Client, without connecting at start-up', async () => {
    const moduleRef = await activate(UNREACHABLE_ENV);
    await moduleRef.init();
    try {
      const first = moduleRef.get(FirstRepository).prisma;
      const second = moduleRef.get(SecondRepository).prisma;
      expect(first).toBeInstanceOf(PrismaService);
      expect(second).toBe(first);
      expect(second.client).toBe(first.client);
      expect(typeof first.client.$queryRaw).toBe('function');
    } finally {
      await moduleRef.close();
    }
  });

  it('closes the client exactly once when the application shuts down', async () => {
    const moduleRef = await activate(UNREACHABLE_ENV);
    await moduleRef.init();
    const disconnect = vi.spyOn(moduleRef.get(PrismaService).client, '$disconnect');
    expect(disconnect).not.toHaveBeenCalled();

    await moduleRef.close();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['DATABASE_URL is missing', {}],
    ['DATABASE_URL is blank', { DATABASE_URL: '' }],
    ['DATABASE_URL is not PostgreSQL', { DATABASE_URL: `mysql://riftroom:${SECRET}@127.0.0.1/riftroom` }],
  ])('activation fails safely when %s: ApiConfigError naming the key, never the value', async (_case, env) => {
    const error = await activationError(env);
    expect(error).toBeInstanceOf(ApiConfigError);
    expect((error as ApiConfigError).problems).toEqual([{ key: 'DATABASE_URL', requirement: 'must be a postgres:// or postgresql:// connection URL' }]);
    expect((error as ApiConfigError).message).not.toContain(SECRET);
    expect((error as ApiConfigError).cause).toBeUndefined();
  });

  it('a failed activation through NestFactory logs nothing of the value (only the fixed nest.error record)', async () => {
    const lines: string[] = [];
    const logger = new PinoNestLogger(createApiLogger({ write: (line: string) => void lines.push(line) }));
    @Module({ imports: [DatabaseModule] })
    class ActivatingModule {}
    // DatabaseModule provides process.env itself (the same object): the real provider is used unchanged.
    vi.stubEnv('DATABASE_URL', `mysql://riftroom:${SECRET}@127.0.0.1/riftroom`);
    try {
      await expect(NestFactory.createApplicationContext(ActivatingModule, { logger, abortOnError: false })).rejects.toBeInstanceOf(ApiConfigError);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(lines.map((line) => (JSON.parse(line) as { event?: string }).event)).toContain('nest.error');
    expect(lines.join('')).not.toContain(SECRET);
  });
});
