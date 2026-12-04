import 'reflect-metadata';
import { Inject, Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { loadDatabaseConfig } from '../../src/platform/config/database-config.js';
import { DatabaseModule } from '../../src/platform/database/database.module.js';
import { createPrismaClient } from '../../src/platform/database/prisma-client.js';
import { PrismaService } from '../../src/platform/database/prisma.service.js';
import { createApiLogger } from '../../src/platform/observability/logger.js';

/*
 * The Nest-managed Prisma Client against a real, migrated PostgreSQL 18 (DATABASE_URL, "Database (Prisma)"
 * workflow): the whole API plus a module that activates DatabaseModule, a query through the injected
 * client, then `app.close()` must close the pool — its server-side connections disappear.
 */
/** Stands in for a module's infrastructure adapter. */
@Injectable()
class ProbeRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async backend(): Promise<{ pid: number; version: number }> {
    const [row] = await this.prisma.client.$queryRaw<{ pid: number; version: number }[]>`
      SELECT pg_backend_pid() AS pid, current_setting('server_version_num')::int AS version`;
    return row!;
  }
}

@Module({ imports: [DatabaseModule], providers: [ProbeRepository] })
class ProbePersistenceModule {}

// An independent client (its own pool) that watches pg_stat_activity from outside the application.
const observer = createPrismaClient(loadDatabaseConfig(process.env));

afterAll(async () => {
  await observer.$disconnect();
});

async function backendAlive(pid: number): Promise<boolean> {
  const [row] = await observer.$queryRaw<{ alive: boolean }[]>`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid = ${pid}) AS alive`;
  return row!.alive;
}

describe('Nest-managed PrismaService against PostgreSQL 18', () => {
  it('queries through the injected client while the API serves /api/health, and closes the pool on shutdown', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, ProbePersistenceModule] }).compile();
    const app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger: createApiLogger({ write: () => undefined }) });
    await app.listen(0, '127.0.0.1');
    let pid: number;
    try {
      const health = await fetch(`${await app.getUrl()}/api/health`);
      expect(health.status).toBe(200);

      const backend = await app.get(ProbeRepository).backend();
      expect(backend.version).toBeGreaterThanOrEqual(180_000);
      expect(backend.version).toBeLessThan(190_000);
      expect(await backendAlive(backend.pid)).toBe(true);
      pid = backend.pid;
    } finally {
      await app.close();
    }

    // The server ends the backend right after the client's Terminate message; allow it a moment.
    let alive = true;
    for (let attempt = 0; alive && attempt < 50; attempt += 1) {
      alive = await backendAlive(pid);
      if (alive) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(alive).toBe(false);
  });
});
