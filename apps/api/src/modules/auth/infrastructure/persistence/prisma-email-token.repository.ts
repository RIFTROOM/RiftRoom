import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { EmailTokenPurpose } from '../../domain/email-token.js';
import type { EmailTokenRepository, EmailTokenUse, NewEmailToken } from '../../application/ports/email-token-repository.port.js';

/** Lower-case hex SHA-256: what token_hash admits (CHECK email_tokens_token_hash_sha256). */
const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * EmailTokenRepository over Prisma: only `emailToken` of the `auth` schema (B6). Used inside `UnitOfWork.run`
 * (RegistrationService), so `issue` holds its lock and `consume` its row lock until the unit of work ends.
 */
@Injectable()
export class PrismaEmailTokenRepository implements EmailTokenRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async issue({ id, userId, purpose, tokenHash, createdAt, expiresAt }: NewEmailToken): Promise<void> {
    const client = this.prisma.client;
    // Serialises the issues of one user and purpose until the transaction ends: two concurrent resends cannot both
    // see "no live token" and leave two live ones. Keyed by a 64-bit hash of a fixed text — no table is locked.
    await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`auth.email_tokens:${purpose}:${userId}`}::text, 0))`;
    await client.emailToken.updateMany({
      where: { userId, purpose, usedAt: null, supersededAt: null },
      data: { supersededAt: createdAt },
    });
    await client.emailToken.create({ data: { id, userId, purpose, tokenHash, createdAt, expiresAt } });
  }

  async consume(tokenHash: string, purpose: EmailTokenPurpose, now: Date): Promise<EmailTokenUse> {
    if (!SHA256_HEX.test(tokenHash)) return { kind: 'invalid' };
    const client = this.prisma.client;
    // One UPDATE … WHERE … RETURNING: a concurrent consumer waits for the row lock, then re-checks the conditions
    // and finds used_at set — exactly one of them consumes the token.
    const [consumed] = await client.emailToken.updateManyAndReturn({
      where: { tokenHash, purpose, usedAt: null, supersededAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
      select: { userId: true },
    });
    if (consumed !== undefined) return { kind: 'consumed', userId: consumed.userId };
    const row = await client.emailToken.findUnique({ where: { tokenHash }, select: { userId: true, purpose: true, usedAt: true } });
    return row !== null && row.purpose === purpose && row.usedAt !== null ? { kind: 'already-used', userId: row.userId } : { kind: 'invalid' };
  }
}
