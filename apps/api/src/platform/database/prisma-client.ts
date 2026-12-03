import { PrismaPg } from '@prisma/adapter-pg';
import type { DatabaseConfig } from '../config/database-config.js';
import { PrismaClient } from './generated/prisma/client.js';

export type { PrismaClient } from './generated/prisma/client.js';

/**
 * The one place that builds a Prisma Client (ARCHITECTURE §5.4, rule B5): Prisma 7 with the
 * `@prisma/adapter-pg` driver adapter over node-postgres. Creating the client opens no connection —
 * the pool connects on the first query — so a caller owns the lifecycle (`$disconnect()`).
 *
 * Stage 5.3a: not registered in Nest yet; the API start-up and `/api/health` do not depend on it.
 */
export function createPrismaClient({ connectionString }: DatabaseConfig): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
