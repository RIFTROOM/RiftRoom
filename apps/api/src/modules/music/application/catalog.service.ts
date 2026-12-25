import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock.js';
import { decodeCursor, encodeCursor, InvalidCursorError } from '../domain/cursor.js';
import { parseLyrics, type Lyrics } from '../domain/lyrics.js';
import { TrackNotFoundError, type Capabilities, type Track } from '../domain/track.js';
import { LIKE_REPOSITORY, type LikeRepository } from './ports/like-repository.port.js';
import type { ResolvedMedia } from './ports/music-provider.port.js';
import { RECENT_PLAY_REPOSITORY, type RecentPlayRepository } from './ports/recent-play-repository.port.js';
import { TRACK_REPOSITORY, type TrackRepository } from './ports/track-repository.port.js';
import { ProviderRegistry } from './provider-registry.js';

/** A catalogue track as one user sees it. */
export interface ListedTrack extends Track {
  readonly liked: boolean;
}

export interface TrackPage {
  readonly tracks: readonly ListedTrack[];
  readonly nextCursor: string | null;
}

export interface ResolvedPlayback {
  readonly trackId: string;
  readonly provider: string;
  readonly media: ResolvedMedia;
  readonly capabilities: Capabilities;
}

/**
 * The catalogue, "liked", "recently played", texts and resolvePlayback (Stage 8.2). The caller's id comes from the
 * session, never from the request: a user can read and change only their own likes and plays.
 */
@Injectable()
export class CatalogService {
  constructor(
    @Inject(ProviderRegistry) private readonly providers: ProviderRegistry,
    @Inject(TRACK_REPOSITORY) private readonly tracks: TrackRepository,
    @Inject(LIKE_REPOSITORY) private readonly likes: LikeRepository,
    @Inject(RECENT_PLAY_REPOSITORY) private readonly plays: RecentPlayRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Searches every active provider; an empty query lists the catalogue. A page holds up to `limit` per provider. */
  async search(userId: string, { query, limit, cursor }: { query: string; limit: number; cursor: string | null }): Promise<TrackPage> {
    // Where each provider goes on; one that has given everything is not in it.
    const after = cursor === null ? null : providerCursors(cursor);
    const found = await Promise.all(
      this.providers.active().flatMap((provider) => {
        const from = after === null ? null : after.get(provider.id);
        if (from === undefined) return [];
        return [
          provider.search({ query, limit, cursor: from }).then(async ({ tracks, nextCursor }) => ({
            tracks: await this.tracks.upsertFromProvider(provider.id, tracks),
            next: nextCursor === null ? [] : [[provider.id, nextCursor]],
          })),
        ];
      }),
    );
    const next = found.flatMap((page) => page.next);
    return {
      tracks: await this.forUser(userId, found.flatMap(({ tracks }) => tracks)),
      nextCursor: next.length === 0 ? null : encodeCursor(next),
    };
  }

  /** The user's liked tracks, newest like first. Ones that are not available now are left out; the like itself stays. */
  async liked(userId: string, page: { limit: number; cursor: string | null }): Promise<TrackPage> {
    const { trackIds, nextCursor } = await this.likes.list(userId, page);
    return { tracks: await this.byIds(userId, trackIds), nextCursor };
  }

  /** What the user played, last played first, each track once; unavailable ones are left out. */
  async recent(userId: string, page: { limit: number; cursor: string | null }): Promise<TrackPage> {
    const { trackIds, nextCursor } = await this.plays.list(userId, page);
    return { tracks: await this.byIds(userId, trackIds), nextCursor };
  }

  /** The user has just started the track. Throws TrackNotFoundError when there is no such track. */
  async played(userId: string, trackId: string): Promise<void> {
    if ((await this.available([trackId])).length === 0) throw new TrackNotFoundError();
    await this.plays.record(userId, trackId, this.clock.now());
  }

  /** These tracks in this order, as the user sees them; ones that are not available now are left out. */
  async byIds(userId: string, trackIds: readonly string[]): Promise<ListedTrack[]> {
    const available = new Map((await this.available(trackIds)).map((track) => [track.id, track]));
    return this.forUser(userId, trackIds.flatMap((id) => available.get(id) ?? []));
  }

  /** Throws TrackNotFoundError for an unknown or unavailable track and for one without a text. */
  async lyrics(trackId: string): Promise<Lyrics> {
    const [source] = await this.tracks.findSources([trackId]);
    const text = source ? await this.providers.get(source.provider)?.getLyrics(source) : null;
    const lyrics = text ? parseLyrics(text) : null;
    if (lyrics === null) throw new TrackNotFoundError();
    return lyrics;
  }

  /** Throws TrackNotFoundError when there is no such track; removing a like never fails. */
  async setLiked(userId: string, trackId: string, liked: boolean): Promise<void> {
    if (!liked) return this.likes.remove(userId, trackId);
    if ((await this.available([trackId])).length === 0) throw new TrackNotFoundError();
    await this.likes.add(userId, trackId, this.clock.now());
  }

  /** How to play the track right now. Throws TrackNotFoundError for an unknown, withdrawn or inactive one. */
  async resolvePlayback(trackId: string): Promise<ResolvedPlayback> {
    const [source] = await this.tracks.findSources([trackId]);
    const provider = source && this.providers.get(source.provider);
    const media = provider ? await provider.resolvePlayback(source) : null;
    if (!provider || media === null) throw new TrackNotFoundError();
    return { trackId, provider: provider.id, media, capabilities: provider.capabilities() };
  }

  private async available(trackIds: readonly string[]): Promise<Track[]> {
    const sources = await this.tracks.findSources(trackIds);
    const found = await Promise.all(
      this.providers.active().map(async (provider) => {
        const own = sources.filter((source) => source.provider === provider.id);
        const tracks = own.length === 0 ? [] : await provider.getTracks(own.map(({ externalId }) => externalId));
        const idOf = new Map(own.map(({ externalId, trackId }) => [externalId, trackId]));
        return tracks.flatMap(({ externalId, ...metadata }) => {
          const id = idOf.get(externalId);
          return id === undefined ? [] : [{ id, ...metadata }];
        });
      }),
    );
    return found.flat();
  }

  private async forUser(userId: string, tracks: readonly Track[]): Promise<ListedTrack[]> {
    const liked = await this.likes.likedAmong(userId, tracks.map(({ id }) => id));
    return tracks.map((track) => ({ ...track, liked: liked.has(track.id) }));
  }
}

const isPair = (pair: unknown): pair is [string, string] => Array.isArray(pair) && pair.length === 2 && pair.every((part) => typeof part === 'string');

function providerCursors(cursor: string): ReadonlyMap<string, string> {
  const value = decodeCursor(cursor);
  if (!Array.isArray(value) || !value.every(isPair)) throw new InvalidCursorError();
  return new Map(value);
}
