import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { CredentialRepository } from '../../application/ports/credential-repository.port.js';
import { isUuid } from './uuid.js';

/** CredentialRepository over Prisma: only `credential` of the `auth` schema (B6). */
@Injectable()
export class PrismaCredentialRepository implements CredentialRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async save(userId: string, passwordHash: string): Promise<void> {
    const now = new Date();
    await this.prisma.client.credential.upsert({
      where: { userId },
      create: { userId, passwordHash, createdAt: now, updatedAt: now },
      update: { passwordHash, updatedAt: now },
    });
  }

  async findHash(userId: string): Promise<string | null> {
    if (!isUuid(userId)) return null;
    const row = await this.prisma.client.credential.findUnique({ where: { userId }, select: { passwordHash: true } });
    return row?.passwordHash ?? null;
  }
}
