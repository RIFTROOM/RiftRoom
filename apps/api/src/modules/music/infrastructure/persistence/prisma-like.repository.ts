import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { LikeRepository } from '../../application/ports/like-repository.port.js';
import { readTimeCursor, timePage } from './time-cursor.js';
import { isUuid } from './uuid.js';

/** "Liked" over Prisma. Every query is bound to one user id. */
@Injectable()
export class PrismaLikeRepository implements LikeRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async add(userId: string, trackId: string, at: Date): Promise<void> {
    // ON CONFLICT DO NOTHING: two clicks at once are one like, and the first time stays.
    await this.prisma.client.trackLike.createMany({ data: [{ userId, trackId, createdAt: at }], skipDuplicates: true });
  }

  async remove(userId: string, trackId: string): Promise<void> {
    if (isUuid(trackId)) await this.prisma.client.trackLike.deleteMany({ where: { userId, trackId } });
  }

  async list(userId: string, { limit, cursor }: { limit: number; cursor: string | null }): Promise<{ trackIds: string[]; nextCursor: string | null }> {
    const after = cursor === null ? null : readTimeCursor(cursor);
    const rows = await this.prisma.client.trackLike.findMany({
      where: { userId, ...(after && { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, trackId: { lt: after.trackId } }] }) },
      orderBy: [{ createdAt: 'desc' }, { trackId: 'desc' }],
      select: { trackId: true, createdAt: true },
      take: limit + 1,
    });
    return timePage(rows.map(({ createdAt, trackId }) => ({ at: createdAt, trackId })), limit);
  }

  async likedAmong(userId: string, trackIds: readonly string[]): Promise<Set<string>> {
    if (trackIds.length === 0) return new Set();
    const rows = await this.prisma.client.trackLike.findMany({
      where: { userId, trackId: { in: [...trackIds] } },
      select: { trackId: true },
    });
    return new Set(rows.map(({ trackId }) => trackId));
  }
}
