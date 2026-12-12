import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { LikeRepository } from '../../application/ports/like-repository.port.js';
import { decodeCursor, encodeCursor, InvalidCursorError, keyOf } from '../../domain/cursor.js';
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
    const after = cursor === null ? null : lastLike(cursor);
    const rows = await this.prisma.client.trackLike.findMany({
      where: { userId, ...(after && { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, trackId: { lt: after.trackId } }] }) },
      orderBy: [{ createdAt: 'desc' }, { trackId: 'desc' }],
      select: { trackId: true, createdAt: true },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = rows.length > limit ? page.at(-1) : undefined;
    return { trackIds: page.map(({ trackId }) => trackId), nextCursor: last ? encodeCursor([last.createdAt.toISOString(), last.trackId]) : null };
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

function lastLike(cursor: string): { createdAt: Date; trackId: string } {
  const [time, trackId] = keyOf(decodeCursor(cursor), 2) as [string, string];
  const createdAt = new Date(time);
  if (Number.isNaN(createdAt.getTime()) || !isUuid(trackId)) throw new InvalidCursorError();
  return { createdAt, trackId };
}
