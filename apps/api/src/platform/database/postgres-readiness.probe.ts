import { Inject, Injectable } from '@nestjs/common';
import type { ReadinessProbe } from '../health/readiness.js';
import { PrismaService } from './prisma.service.js';

/** Readiness of PostgreSQL: `SELECT 1` through the application's own Prisma Client and pool. */
@Injectable()
export class PostgresReadinessProbe implements ReadinessProbe {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async check(): Promise<void> {
    await this.prisma.client.$queryRaw`SELECT 1`;
  }
}
