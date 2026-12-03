import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { loadDatabaseConfig } from '../config/database-config.js';
import { createPrismaClient, type PrismaClient } from './prisma-client.js';

/** The environment DatabaseModule reads DATABASE_URL from (`process.env`; replaced in tests). */
export const DATABASE_ENV = Symbol('DATABASE_ENV');
export type DatabaseEnv = Readonly<Record<string, string | undefined>>;

/** The PrismaClient of PrismaService, for adapters that need the client itself (the transactional adapter). */
export const PRISMA_CLIENT = Symbol('PRISMA_CLIENT');

/**
 * The one Prisma Client of the Nest application (ARCHITECTURE §5.4), built by createPrismaClient() over
 * @prisma/adapter-pg. Available only where DatabaseModule is imported — platform/database and
 * modules/<module>/infrastructure (rule B5).
 *
 * - Construction validates DATABASE_URL: a missing or invalid value fails the activation with
 *   ApiConfigError, which names the key but never the value.
 * - No connection is opened at start-up: the pool connects on the first query (readiness is a later step).
 * - On shutdown the pool is closed, after Nest has stopped the HTTP server (onApplicationShutdown runs
 *   last in `app.close()`), so requests in flight finish first.
 */
@Injectable()
export class PrismaService implements OnApplicationShutdown {
  readonly client: PrismaClient;

  constructor(@Inject(DATABASE_ENV) env: DatabaseEnv) {
    this.client = createPrismaClient(loadDatabaseConfig(env));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
