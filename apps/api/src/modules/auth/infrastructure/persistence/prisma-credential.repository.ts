import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { CredentialRepository, StoredCredential } from '../../application/ports/credential-repository.port.js';
import { isUuid } from './uuid.js';

/** CredentialRepository over Prisma: only `credential` / `auth.credentials` of the `auth` schema (B6). */
@Injectable()
export class PrismaCredentialRepository implements CredentialRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async save(userId: string, passwordHash: string): Promise<void> {
    const now = new Date();
    await this.prisma.client.credential.upsert({
      where: { userId },
      create: { userId, passwordHash, passwordVersion: 1, createdAt: now, updatedAt: now },
      update: { passwordHash, passwordVersion: { increment: 1 }, updatedAt: now },
    });
  }

  async find(userId: string): Promise<StoredCredential | null> {
    if (!isUuid(userId)) return null;
    const row = await this.prisma.client.credential.findUnique({ where: { userId }, select: { passwordHash: true, passwordVersion: true } });
    return row === null ? null : { passwordHash: row.passwordHash, version: row.passwordVersion };
  }

  async rehash(userId: string, previousHash: string, newHash: string): Promise<boolean> {
    if (!isUuid(userId)) return false;
    // Conditional: a concurrent new password changed the hash, so this matches nothing (PostgreSQL re-checks the
    // condition on the latest row version after waiting for the writer).
    const { count } = await this.prisma.client.credential.updateMany({
      where: { userId, passwordHash: previousHash },
      data: { passwordHash: newHash, updatedAt: new Date() },
    });
    return count > 0;
  }

  async lockVersion(userId: string): Promise<number | null> {
    if (!isUuid(userId)) return null;
    const [row] = await this.prisma.client.$queryRaw<{ version: number }[]>`
      SELECT password_version AS version FROM auth.credentials WHERE user_id = ${userId}::uuid FOR SHARE`;
    return row?.version ?? null;
  }
}
