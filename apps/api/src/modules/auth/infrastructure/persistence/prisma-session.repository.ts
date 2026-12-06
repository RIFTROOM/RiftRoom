import { isIP } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import { SESSION_IDLE_TIMEOUT_MS, type Session } from '../../domain/session.js';
import type { NewSession, SessionRepository } from '../../application/ports/session-repository.port.js';
import { isUuid } from './uuid.js';

/**
 * SessionRepository over Prisma: only `session` of the `auth` schema (B6). Conditional writes (`updateMany` with
 * the state in the WHERE clause) make touch and revocation safe against each other without locks.
 */
@Injectable()
export class PrismaSessionRepository implements SessionRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async add({ id, userId, tokenHash, createdAt, lastSeenAt, expiresAt, ip, userAgent }: NewSession): Promise<void> {
    await this.prisma.client.session.create({
      // The `inet` column takes only an IP address; anything else (a proxy's garbage) is stored as unknown.
      data: { id, userId, tokenHash, createdAt, lastSeenAt, expiresAt, ip: ip !== null && isIP(ip) !== 0 ? ip : null, userAgent },
    });
  }

  async findByTokenHash(tokenHash: string): Promise<Session | null> {
    const row = await this.prisma.client.session.findUnique({ where: { tokenHash } });
    return row === null ? null : toSession(row);
  }

  async findUnrevokedByUser(userId: string): Promise<Session[]> {
    if (!isUuid(userId)) return [];
    const rows = await this.prisma.client.session.findMany({ where: { userId, revokedAt: null }, orderBy: { createdAt: 'asc' } });
    return rows.map(toSession);
  }

  async findActiveByUser(userId: string, now: Date, { first, limit }: { readonly first?: string; readonly limit: number }): Promise<Session[]> {
    if (!isUuid(userId) || limit < 1) return [];
    // Active = what isWithinLifetime decides: before the absolute expiry and within the idle timeout.
    const active = { userId, revokedAt: null, expiresAt: { gt: now }, lastSeenAt: { gt: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS) } };
    const head = first !== undefined && isUuid(first) ? await this.prisma.client.session.findFirst({ where: { ...active, id: first } }) : null;
    const rest = await this.prisma.client.session.findMany({
      where: head === null ? active : { ...active, id: { not: head.id } },
      orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
      take: head === null ? limit : limit - 1,
    });
    return [...(head === null ? [] : [head]), ...rest].map(toSession);
  }

  async touch(id: string, now: Date): Promise<Session | null> {
    const { count } = await this.prisma.client.session.updateMany({
      where: { id, revokedAt: null, expiresAt: { gt: now } },
      data: { lastSeenAt: now },
    });
    if (count === 0) return null;
    const session = await this.prisma.client.session.findUnique({ where: { id } });
    // Revoked between the two statements: report it as revoked.
    return session !== null && session.revokedAt === null ? toSession(session) : null;
  }

  async markRevoked(userId: string, ids: readonly string[], now: Date): Promise<number> {
    const valid = ids.filter(isUuid);
    if (valid.length === 0 || !isUuid(userId)) return 0;
    const { count } = await this.prisma.client.session.updateMany({
      where: { id: { in: valid }, userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return count;
  }
}

/** Field by field: a column added to auth.sessions later does not reach the domain unnoticed. */
function toSession({ id, userId, tokenHash, createdAt, lastSeenAt, expiresAt, revokedAt, ip, userAgent }: Session): Session {
  return { id, userId, tokenHash, createdAt, lastSeenAt, expiresAt, revokedAt, ip, userAgent };
}
