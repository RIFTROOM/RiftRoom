import { Module } from '@nestjs/common';
import { ClsPluginTransactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { ClsModule } from 'nestjs-cls';
import { UNIT_OF_WORK } from '../../shared/unit-of-work.js';
import { DatabaseModule } from './database.module.js';
import type { PrismaClient } from './prisma-client.js';
import { PrismaUnitOfWork } from './prisma-unit-of-work.js';
import { PRISMA_CLIENT } from './prisma.service.js';
import { TransactionalPrisma } from './transactional-prisma.js';

/**
 * Explicit activation of transactions: a module's infrastructure imports UnitOfWorkModule (B5) and gets
 * the UnitOfWork port (UNIT_OF_WORK) and TransactionalPrisma for its repositories. AppModule does not
 * import it — the API start-up and /api/health need no database.
 *
 * Built on DatabaseModule, so transactions run on the one Nest-managed PrismaClient. CLS is registered
 * without middleware, guard or interceptor: HTTP handling is unchanged; each unit of work opens its own
 * CLS context. A static module: imported by several modules, it is still created once.
 */
@Module({
  imports: [
    DatabaseModule,
    ClsModule.forRoot({
      plugins: [
        new ClsPluginTransactional({
          imports: [DatabaseModule],
          // No sqlFlavor on purpose: no savepoints, nested units of work join (src/shared/unit-of-work.ts).
          adapter: new TransactionalAdapterPrisma<PrismaClient>({ prismaInjectionToken: PRISMA_CLIENT }),
        }),
      ],
    }),
  ],
  providers: [PrismaUnitOfWork, { provide: UNIT_OF_WORK, useExisting: PrismaUnitOfWork }, TransactionalPrisma],
  exports: [UNIT_OF_WORK, TransactionalPrisma],
})
export class UnitOfWorkModule {}
