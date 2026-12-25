import { Inject, Injectable } from '@nestjs/common';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import { ID_GENERATOR, type IdGenerator } from '../../../../shared/id-generator.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../../shared/unit-of-work.js';
import type { ProviderTrack } from '../../application/ports/music-provider.port.js';
import type { TrackRepository } from '../../application/ports/track-repository.port.js';
import type { Track, TrackSource } from '../../domain/track.js';
import { isUuid } from './uuid.js';

/** Serialises the first import of a provider's tracks (pg advisory lock, released with the transaction). */
const IMPORT_LOCK = 8_020_001;

const METADATA = { id: true, title: true, artists: true, album: true, durationMs: true, attribution: true, genre: true, coverVersion: true, hasLyrics: true } as const;

/** The catalogue over Prisma (B5, B6: models of the `music` schema only). */
@Injectable()
export class PrismaTrackRepository implements TrackRepository {
  constructor(
    @Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async upsertFromProvider(provider: string, tracks: readonly ProviderTrack[]): Promise<Track[]> {
    if (tracks.length === 0) return [];
    // The usual case — a search for tracks that are known and unchanged — is one read and no transaction.
    const known = await this.known(provider, tracks);
    const stale = tracks.filter((track) => !same(track, known.get(track.externalId)));
    if (stale.length > 0) await this.unitOfWork.run(() => this.write(provider, stale));
    const stored = stale.length > 0 ? await this.known(provider, tracks) : known;
    return tracks.flatMap(({ externalId }) => stored.get(externalId) ?? []);
  }

  async findSources(trackIds: readonly string[]): Promise<TrackSource[]> {
    const valid = trackIds.filter(isUuid);
    if (valid.length === 0) return [];
    return this.prisma.client.trackSource.findMany({
      where: { trackId: { in: valid } },
      select: { trackId: true, provider: true, externalId: true },
    });
  }

  private async known(provider: string, tracks: readonly ProviderTrack[]): Promise<Map<string, Track>> {
    const rows = await this.prisma.client.trackSource.findMany({
      where: { provider, externalId: { in: tracks.map(({ externalId }) => externalId) } },
      select: { externalId: true, track: { select: METADATA } },
    });
    return new Map(rows.map(({ externalId, track }) => [externalId, track]));
  }

  private async write(provider: string, tracks: readonly ProviderTrack[]): Promise<void> {
    await this.prisma.client.$executeRaw`SELECT pg_advisory_xact_lock(${IMPORT_LOCK}::bigint)`;
    // Read again under the lock: another request may have stored some of them meanwhile.
    const known = await this.known(provider, tracks);
    for (const { externalId, artists, title, album, durationMs, attribution, genre, coverVersion, hasLyrics } of tracks) {
      const data = { title, artists: [...artists], album, durationMs, attribution, genre, coverVersion, hasLyrics };
      const track = known.get(externalId);
      if (track) {
        await this.prisma.client.track.update({ where: { id: track.id }, data: { ...data, updatedAt: new Date() } });
      } else {
        await this.prisma.client.track.create({
          data: { id: this.ids.next(), ...data, sources: { create: { id: this.ids.next(), provider, externalId } } },
        });
      }
    }
  }
}

function same(track: ProviderTrack, known: Track | undefined): boolean {
  return (
    known !== undefined &&
    known.title === track.title &&
    known.album === track.album &&
    known.durationMs === track.durationMs &&
    known.attribution === track.attribution &&
    known.genre === track.genre &&
    known.coverVersion === track.coverVersion &&
    known.hasLyrics === track.hasLyrics &&
    known.artists.length === track.artists.length &&
    known.artists.every((artist, index) => artist === track.artists[index])
  );
}
