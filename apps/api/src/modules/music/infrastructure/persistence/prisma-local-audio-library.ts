import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { LocalAudioEntry, LocalAudioFile, LocalAudioLibrary } from '../../application/ports/local-audio-library.port.js';
import type { ProviderPage, ProviderTrack, SearchPage } from '../../application/ports/music-provider.port.js';
import { decodeCursor, encodeCursor, keyOf } from '../../domain/cursor.js';
import { searchTerms, searchTextOf } from '../../domain/search.js';

const TRACK = { externalId: true, title: true, artists: true, album: true, durationMs: true, attribution: true } as const;

/** `%` and `_` are wildcards of LIKE, which Prisma's `contains` becomes; a user means the characters. */
const literal = (term: string) => term.replaceAll(/[\\%_]/g, String.raw`\$&`);

/** RIFTROOM's own audio library over Prisma (music.local_audio_tracks). */
@Injectable()
export class PrismaLocalAudioLibrary implements LocalAudioLibrary {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async save({ track, rights, importedAt, storageKey, mimeType, byteSize, sha256 }: LocalAudioEntry): Promise<'created' | 'updated'> {
    const { externalId, title, artists, album, durationMs, attribution } = track;
    const data = {
      title,
      artists: [...artists],
      album,
      durationMs,
      attribution,
      searchText: searchTextOf(track),
      storageKey,
      mimeType,
      byteSize,
      sha256,
      origin: rights.origin.kind,
      license: rights.rights.license,
      rights: { origin: { ...rights.origin }, rights: { ...rights.rights }, approval: { ...rights.approval } },
      approvedBy: rights.approval.approvedBy,
      approvedAt: new Date(rights.approval.approvedAt),
      updatedAt: importedAt,
      withdrawnAt: null,
    };
    const existing = await this.prisma.client.localAudioTrack.findUnique({ where: { externalId }, select: { externalId: true } });
    await this.prisma.client.localAudioTrack.upsert({ where: { externalId }, create: { externalId, importedAt, ...data }, update: data });
    return existing === null ? 'created' : 'updated';
  }

  async withdraw(externalId: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.client.localAudioTrack.updateMany({
      where: { externalId, withdrawnAt: null },
      data: { withdrawnAt: at, updatedAt: at },
    });
    return count === 1;
  }

  async withdrawnAt(externalId: string): Promise<Date | null> {
    const row = await this.prisma.client.localAudioTrack.findUnique({ where: { externalId }, select: { withdrawnAt: true } });
    return row?.withdrawnAt ?? null;
  }

  async search({ query, limit, cursor }: SearchPage): Promise<ProviderPage> {
    const [title, externalId] = cursor === null ? [] : keyOf(decodeCursor(cursor), 2);
    const rows = await this.prisma.client.localAudioTrack.findMany({
      where: {
        withdrawnAt: null,
        AND: searchTerms(query).map((term) => ({ searchText: { contains: literal(term) } })),
        ...(title !== undefined && externalId !== undefined && { OR: [{ title: { gt: title } }, { title, externalId: { gt: externalId } }] }),
      },
      orderBy: [{ title: 'asc' }, { externalId: 'asc' }],
      select: TRACK,
      take: limit + 1,
    });
    const tracks = rows.slice(0, limit);
    const last = rows.length > limit ? tracks.at(-1) : undefined;
    return { tracks, nextCursor: last ? encodeCursor([last.title, last.externalId]) : null };
  }

  findTracks(externalIds: readonly string[]): Promise<ProviderTrack[]> {
    return this.prisma.client.localAudioTrack.findMany({ where: { externalId: { in: [...externalIds] }, withdrawnAt: null }, select: TRACK });
  }

  findFile(externalId: string): Promise<LocalAudioFile | null> {
    return this.prisma.client.localAudioTrack.findFirst({
      where: { externalId, withdrawnAt: null },
      select: { storageKey: true, mimeType: true, byteSize: true, sha256: true },
    });
  }
}
