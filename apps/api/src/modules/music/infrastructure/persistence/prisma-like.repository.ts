import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { LikeRepository } from '../../application/ports/like-repository.port.js';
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

  async list(userId: string, { limit, offset }: { limit: number; offset: number }): Promise<{ trackIds: string[]; hasMore: boolean }> {
    const rows = await this.prisma.client.trackLike.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { trackId: 'desc' }],
      select: { trackId: true },
      skip: offset,
      take: limit + 1,
    });
    return { trackIds: rows.slice(0, limit).map(({ trackId }) => trackId), hasMore: rows.length > limit };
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
