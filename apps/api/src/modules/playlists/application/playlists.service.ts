import { Inject, Injectable } from '@nestjs/common';
import { PLAYLIST_TRACK_LIMIT, PLAYLISTS_PER_USER, type PlaylistDetailsResponse, type PlaylistSummaryDto } from '@riftroom/contracts';
import { CLOCK, type Clock } from '../../../shared/clock.js';
import { ID_GENERATOR, type IdGenerator } from '../../../shared/id-generator.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/unit-of-work.js';
import { normalizeTitle, PlaylistLimitError, PlaylistNotFoundError } from '../domain/playlist.js';
import { positionBetween } from '../domain/position.js';
import { PLAYLIST_REPOSITORY, type PlaylistPlace, type PlaylistRepository } from './ports/playlist-repository.port.js';
import { TRACK_CATALOG, type TrackCatalog } from './ports/track-catalog.port.js';

/**
 * A listener's own playlists (ROADMAP Stage 11.1–11.2). The owner comes from the session, never from the request;
 * somebody else's playlist is PlaylistNotFoundError. Changes of one playlist are serialised by its row lock, so two
 * tabs cannot give two tracks the same place or pass the limit.
 */
@Injectable()
export class PlaylistsService {
  constructor(
    @Inject(PLAYLIST_REPOSITORY) private readonly playlists: PlaylistRepository,
    @Inject(TRACK_CATALOG) private readonly catalog: TrackCatalog,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** `containing` — also says which of them hold this track. */
  async list(ownerId: string, containing: string | null): Promise<PlaylistSummaryDto[]> {
    const [playlists, holding] = await Promise.all([this.playlists.list(ownerId), containing === null ? null : this.playlists.containing(ownerId, containing)]);
    const firstIds = [...new Set(playlists.flatMap(({ firstTrackId }) => firstTrackId ?? []))];
    const covers = new Map((await this.catalog.getTracks(ownerId, firstIds)).map(({ id, coverUrl }) => [id, coverUrl]));
    return playlists.map(({ id, title, trackCount, firstTrackId }) => ({
      id,
      title,
      trackCount,
      coverUrl: (firstTrackId && covers.get(firstTrackId)) ?? null,
      contains: holding === null ? null : holding.has(id),
    }));
  }

  async create(ownerId: string, rawTitle: string): Promise<PlaylistSummaryDto> {
    const playlist = { id: this.ids.next(), title: normalizeTitle(rawTitle) };
    await this.unitOfWork.run(async () => {
      await this.playlists.lockOwner(ownerId);
      if ((await this.playlists.list(ownerId)).length >= PLAYLISTS_PER_USER) throw new PlaylistLimitError();
      await this.playlists.create(ownerId, playlist, this.clock.now());
    });
    return { ...playlist, trackCount: 0, coverUrl: null, contains: null };
  }

  async details(ownerId: string, playlistId: string): Promise<PlaylistDetailsResponse> {
    const playlist = await this.playlists.find(ownerId, playlistId);
    if (playlist === null) throw new PlaylistNotFoundError();
    const places = await this.playlists.places(playlistId);
    return { id: playlist.id, title: playlist.title, tracks: await this.catalog.getTracks(ownerId, places.map(({ trackId }) => trackId)) };
  }

  async rename(ownerId: string, playlistId: string, rawTitle: string): Promise<void> {
    const title = normalizeTitle(rawTitle);
    await this.change(ownerId, playlistId, () => this.playlists.rename(playlistId, title));
  }

  async remove(ownerId: string, playlistId: string): Promise<void> {
    if (!(await this.playlists.remove(ownerId, playlistId))) throw new PlaylistNotFoundError();
  }

  /** Idempotent: a track that is already there keeps its place. */
  async setTrack(ownerId: string, playlistId: string, trackId: string, included: boolean): Promise<void> {
    if (included && (await this.catalog.getTracks(ownerId, [trackId])).length === 0) throw new PlaylistNotFoundError();
    await this.change(ownerId, playlistId, async (places) => {
      if (!included) return this.playlists.removeTrack(playlistId, trackId);
      if (places.some((place) => place.trackId === trackId)) return;
      if (places.length >= PLAYLIST_TRACK_LIMIT) throw new PlaylistLimitError();
      await this.playlists.place(playlistId, { trackId, position: positionBetween(places.at(-1)?.position ?? null, null) }, this.clock.now());
    });
  }

  /** Puts the track right before another one of the playlist; null — to the end. */
  async moveTrack(ownerId: string, playlistId: string, trackId: string, before: string | null): Promise<void> {
    await this.change(ownerId, playlistId, async (places) => {
      if (before === trackId) return;
      const rest = places.filter((place) => place.trackId !== trackId);
      const at = before === null ? rest.length : rest.findIndex((place) => place.trackId === before);
      if (rest.length === places.length || at === -1) throw new PlaylistNotFoundError();
      const position = positionBetween(rest[at - 1]?.position ?? null, rest[at]?.position ?? null);
      await this.playlists.place(playlistId, { trackId, position }, this.clock.now());
    });
  }

  private change(ownerId: string, playlistId: string, work: (places: readonly PlaylistPlace[]) => Promise<void>): Promise<void> {
    return this.unitOfWork.run(async () => {
      if (!(await this.playlists.lock(ownerId, playlistId, this.clock.now()))) throw new PlaylistNotFoundError();
      await work(await this.playlists.places(playlistId));
    });
  }
}
