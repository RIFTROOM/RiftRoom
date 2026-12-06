import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import { emailTokenExpiry, type EmailTokenPurpose } from '../../domain/email-token.js';
import type { EmailTokenRepository, EmailTokenUse, IssuedEmailToken, NewEmailToken } from '../../application/ports/email-token-repository.port.js';

/** Lower-case hex SHA-256: what token_hash admits (CHECK email_tokens_token_hash_sha256). */
const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * The text whose 64-bit hash (`hashtextextended(…, 0)`) keys the transaction-scoped advisory lock of one user's tokens
 * of one purpose. Exported for the container tests, which hold the same lock to order concurrent requests.
 */
export function emailTokenLockKey(purpose: EmailTokenPurpose, userId: string): string {
  return `auth.email_tokens:${purpose}:${userId}`;
}

/**
 * EmailTokenRepository over Prisma: only `emailToken` / `auth.email_tokens` of the `auth` schema (B6). Used inside
 * `UnitOfWork.run` (RegistrationService), so the advisory lock and the row locks last until the unit of work ends.
 *
 * Time is PostgreSQL's `clock_timestamp()` (not `now()`, the start of the transaction — before any lock wait),
 * truncated to the column precision (TIMESTAMPTZ(3)) so a value read back into a JS Date is exactly the stored one.
 */
@Injectable()
export class PrismaEmailTokenRepository implements EmailTokenRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async lock(userId: string, purpose: EmailTokenPurpose): Promise<void> {
    // Keyed by a 64-bit hash of a fixed text — no table is locked. Re-entrant within the transaction.
    await this.prisma.client.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${emailTokenLockKey(purpose, userId)}::text, 0))`;
  }

  async issue({ id, userId, purpose, tokenHash }: NewEmailToken): Promise<IssuedEmailToken> {
    await this.lock(userId, purpose);
    const client = this.prisma.client;
    // After the lock: what an issue we waited for committed is visible here (READ COMMITTED, a new statement).
    const [instant] = await client.$queryRaw<{ at: Date }[]>`
      SELECT GREATEST(date_trunc('milliseconds', clock_timestamp()), max(created_at)) AS at
      FROM auth.email_tokens WHERE user_id = ${userId}::uuid AND purpose = ${purpose}::auth.email_token_purpose`;
    const createdAt = instant!.at;
    const expiresAt = emailTokenExpiry(createdAt, purpose);
    await client.emailToken.updateMany({
      where: { userId, purpose, usedAt: null, supersededAt: null },
      data: { supersededAt: createdAt },
    });
    await client.emailToken.create({ data: { id, userId, purpose, tokenHash, createdAt, expiresAt } });
    return { createdAt, expiresAt };
  }

  async consume(tokenHash: string, purpose: EmailTokenPurpose): Promise<EmailTokenUse> {
    if (!SHA256_HEX.test(tokenHash)) return { kind: 'invalid' };
    const client = this.prisma.client;
    // Whose token it is decides which lock to take; user_id never changes, so reading it unlocked is safe.
    const owner = await client.emailToken.findUnique({ where: { tokenHash }, select: { userId: true, purpose: true } });
    if (owner === null || owner.purpose !== purpose) return { kind: 'invalid' };
    await this.lock(owner.userId, purpose);
    // One UPDATE … WHERE … RETURNING with one instant, read after the lock: a concurrent consumer of the same token
    // waited for the lock (and for the row lock) and finds used_at set — exactly one of them consumes the token.
    const [consumed] = await client.$queryRaw<{ userId: string; at: Date }[]>`
      WITH clock AS (SELECT date_trunc('milliseconds', clock_timestamp()) AS now)
      UPDATE auth.email_tokens AS t SET used_at = GREATEST(clock.now, t.created_at)
      FROM clock
      WHERE t.token_hash = ${tokenHash} AND t.purpose = ${purpose}::auth.email_token_purpose
        AND t.used_at IS NULL AND t.superseded_at IS NULL AND t.expires_at > clock.now
      RETURNING t.user_id::text AS "userId", t.used_at AS at`;
    if (consumed !== undefined) return { kind: 'consumed', userId: consumed.userId, at: consumed.at };
    const row = await client.emailToken.findUnique({ where: { tokenHash }, select: { usedAt: true } });
    return row !== null && row.usedAt !== null ? { kind: 'already-used', userId: owner.userId } : { kind: 'invalid' };
  }

  async ownerOfLive(tokenHash: string, purpose: EmailTokenPurpose): Promise<string | null> {
    if (!SHA256_HEX.test(tokenHash)) return null;
    const [row] = await this.prisma.client.$queryRaw<{ userId: string }[]>`
      SELECT user_id::text AS "userId" FROM auth.email_tokens
      WHERE token_hash = ${tokenHash} AND purpose = ${purpose}::auth.email_token_purpose
        AND used_at IS NULL AND superseded_at IS NULL AND expires_at > date_trunc('milliseconds', clock_timestamp())`;
    return row?.userId ?? null;
  }
}
