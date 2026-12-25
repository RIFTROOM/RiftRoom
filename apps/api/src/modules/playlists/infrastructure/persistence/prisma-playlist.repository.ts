import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { PlaylistOverview, PlaylistPlace, PlaylistRepository, StoredPlaylist } from '../../application/ports/playlist-repository.port.js';

/** Playlists over Prisma (B5, B6: models of the `playlists` schema only). */
@Injectable()
export class PrismaPlaylistRepository implements PlaylistRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async list(ownerId: string): Promise<PlaylistOverview[]> {
    const rows = await this.prisma.client.playlist.findMany({
      where: { ownerId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, _count: { select: { tracks: true } }, tracks: { select: { trackId: true }, orderBy: { position: 'asc' }, take: 1 } },
    });
    return rows.map(({ id, title, _count, tracks }) => ({ id, title, trackCount: _count.tracks, firstTrackId: tracks[0]?.trackId ?? null }));
  }

  async containing(ownerId: string, trackId: string): Promise<Set<string>> {
    const rows = await this.prisma.client.playlistTrack.findMany({ where: { trackId, playlist: { ownerId } }, select: { playlistId: true } });
    return new Set(rows.map(({ playlistId }) => playlistId));
  }

  async create(ownerId: string, { id, title }: StoredPlaylist, at: Date): Promise<void> {
    await this.prisma.client.playlist.create({ data: { id, ownerId, title, createdAt: at, updatedAt: at } });
  }

  find(ownerId: string, playlistId: string): Promise<StoredPlaylist | null> {
    return this.prisma.client.playlist.findFirst({ where: { id: playlistId, ownerId }, select: { id: true, title: true } });
  }

  places(playlistId: string): Promise<PlaylistPlace[]> {
    return this.prisma.client.playlistTrack.findMany({ where: { playlistId }, orderBy: [{ position: 'asc' }, { trackId: 'asc' }], select: { trackId: true, position: true } });
  }

  async lock(ownerId: string, playlistId: string, at: Date): Promise<boolean> {
    // The update takes the row lock and is the "changed" mark at once.
    const { count } = await this.prisma.client.playlist.updateMany({ where: { id: playlistId, ownerId }, data: { updatedAt: at } });
    return count === 1;
  }

  async lockOwner(ownerId: string): Promise<void> {
    await this.prisma.client.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`playlists:${ownerId}`}, 0))`;
  }

  async rename(playlistId: string, title: string): Promise<void> {
    await this.prisma.client.playlist.update({ where: { id: playlistId }, data: { title } });
  }

  async place(playlistId: string, { trackId, position }: PlaylistPlace, at: Date): Promise<void> {
    await this.prisma.client.playlistTrack.upsert({
      where: { playlistId_trackId: { playlistId, trackId } },
      create: { playlistId, trackId, position, addedAt: at },
      update: { position },
    });
  }

  async removeTrack(playlistId: string, trackId: string): Promise<void> {
    await this.prisma.client.playlistTrack.deleteMany({ where: { playlistId, trackId } });
  }

  async remove(ownerId: string, playlistId: string): Promise<boolean> {
    const { count } = await this.prisma.client.playlist.deleteMany({ where: { id: playlistId, ownerId } });
    return count === 1;
  }
}
