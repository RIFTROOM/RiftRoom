import { PrismaPg } from '@prisma/adapter-pg';
import type { DatabaseConfig } from '../config/database-config.js';
import { PrismaClient } from './generated/prisma/client.js';

export type { PrismaClient } from './generated/prisma/client.js';

/**
 * How long the pool waits for a connection — opening a new one or getting a free one — before the query
 * fails. node-postgres waits for ever by default, so an unreachable database would hang every request
 * (and `GET /api/health/ready`) instead of failing.
 */
export const DATABASE_CONNECTION_TIMEOUT_MS = 5_000;

/**
 * The one place that builds a Prisma Client (ARCHITECTURE §5.4, rule B5): Prisma 7 with the
 * `@prisma/adapter-pg` driver adapter over node-postgres. Creating the client opens no connection —
 * the pool connects on the first query — so a caller owns the lifecycle (`$disconnect()`).
 */
export function createPrismaClient({ connectionString }: DatabaseConfig): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: DATABASE_CONNECTION_TIMEOUT_MS }),
  });
}
