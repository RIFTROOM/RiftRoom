import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { RecentPlayRepository } from '../../application/ports/recent-play-repository.port.js';
import { readTimeCursor, timePage } from './time-cursor.js';

/** "Recently played" over Prisma. Every query is bound to one user id. */
@Injectable()
export class PrismaRecentPlayRepository implements RecentPlayRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async record(userId: string, trackId: string, at: Date): Promise<void> {
    // One statement: two tabs starting the same track at once cannot collide, and the later time wins.
    await this.prisma.client.$executeRaw`
      INSERT INTO "music"."recent_plays" ("user_id", "track_id", "played_at") VALUES (${userId}::uuid, ${trackId}::uuid, ${at})
      ON CONFLICT ("user_id", "track_id") DO UPDATE SET "played_at" = GREATEST("recent_plays"."played_at", EXCLUDED."played_at")`;
  }

  async list(userId: string, { limit, cursor }: { limit: number; cursor: string | null }): Promise<{ trackIds: string[]; nextCursor: string | null }> {
    const after = cursor === null ? null : readTimeCursor(cursor);
    const rows = await this.prisma.client.recentPlay.findMany({
      where: { userId, ...(after && { OR: [{ playedAt: { lt: after.at } }, { playedAt: after.at, trackId: { lt: after.trackId } }] }) },
      orderBy: [{ playedAt: 'desc' }, { trackId: 'desc' }],
      select: { trackId: true, playedAt: true },
      take: limit + 1,
    });
    return timePage(rows.map(({ playedAt, trackId }) => ({ at: playedAt, trackId })), limit);
  }
}
