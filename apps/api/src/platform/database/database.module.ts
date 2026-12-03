import { Module } from '@nestjs/common';
import { DATABASE_ENV, PRISMA_CLIENT, PrismaService } from './prisma.service.js';

/**
 * Explicit activation of the database: a Nest module that imports DatabaseModule gets PrismaService;
 * nothing else does. AppModule does not import it, so the API start-up and /api/health run without
 * DATABASE_URL. Under B5 only platform/database and modules/<module>/infrastructure may import it.
 *
 * A static module on purpose: Nest creates it once per application however many modules import it, so
 * there is exactly one PrismaService, one Prisma Client and one connection pool.
 */
@Module({
  providers: [
    { provide: DATABASE_ENV, useValue: process.env },
    PrismaService,
    { provide: PRISMA_CLIENT, inject: [PrismaService], useFactory: (prisma: PrismaService) => prisma.client },
  ],
  exports: [PrismaService, PRISMA_CLIENT],
})
export class DatabaseModule {}
