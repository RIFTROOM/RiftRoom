import { Body, Controller, Get, Header, HttpCode, Inject, Param, Put, Query, UseGuards } from '@nestjs/common';
import {
  SetLikeRequestSchema,
  TrackIdSchema,
  TrackListQuerySchema,
  TrackPlayedRequestSchema,
  type PlaybackDescriptor,
  type TrackListResponse,
  type TrackLyrics,
} from '@riftroom/contracts';
import { ApiErrorException } from '../../../../platform/http/api-error.exception.js';
import { JsonBodyGuard } from '../../../../platform/http/json-body.guard.js';
import { CurrentUser } from '../../../../platform/http/session/current-user.decorator.js';
import { SessionGuard } from '../../../../platform/http/session/session.guard.js';
import type { AuthenticatedSession } from '../../../../shared/session-validator.js';
import { CatalogService, type TrackPage } from '../../application/catalog.service.js';
import { toTrackDto } from '../../application/track-dto.js';
import { InvalidCursorError } from '../../domain/cursor.js';
import { TrackNotFoundError } from '../../domain/track.js';

/**
 * The catalogue, "liked" and resolvePlayback (Stage 8.2), docs/implementation/PLAYBACK_MUSIC.md. Every route needs a
 * valid session of an active, verified account (SessionGuard, 401 otherwise); the user is the session's, never a
 * parameter. Answers are private: `Cache-Control: no-store`.
 *
 * - GET /api/music/tracks?query=&limit=&cursor= → 200 TrackListResponse (an empty query lists everything).
 * - GET /api/music/tracks/:trackId/playback → 200 PlaybackDescriptor; 404 unknown or not available any more.
 * - GET /api/music/liked?limit=&cursor= → 200 TrackListResponse, newest like first.
 * - PUT /api/music/liked/:trackId {liked} → 204; idempotent.
 * - GET /api/music/recent?limit=&cursor= → 200 TrackListResponse, last played first · PUT /api/music/recent/:trackId {} → 204.
 * - GET /api/music/tracks/:trackId/lyrics → 200 TrackLyrics; 404 also for a track without a text.
 */
@Controller('music')
@UseGuards(SessionGuard)
export class MusicController {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  @Get('tracks')
  @Header('Cache-Control', 'no-store')
  async search(@CurrentUser() { userId }: AuthenticatedSession, @Query() query: unknown): Promise<TrackListResponse> {
    return toResponse(await found(() => this.catalog.search(userId, pageOf(query))));
  }

  @Get('tracks/:trackId/playback')
  @Header('Cache-Control', 'no-store')
  async playback(@Param('trackId') trackId: string): Promise<PlaybackDescriptor> {
    const { provider, media, capabilities } = await found(() => this.catalog.resolvePlayback(validId(trackId)));
    return { trackId, provider, media, capabilities };
  }

  @Get('tracks/:trackId/lyrics')
  @Header('Cache-Control', 'no-store')
  async lyrics(@Param('trackId') trackId: string): Promise<TrackLyrics> {
    const { synced, lines } = await found(() => this.catalog.lyrics(validId(trackId)));
    return { trackId, synced, lines: [...lines] };
  }

  @Get('recent')
  @Header('Cache-Control', 'no-store')
  async recent(@CurrentUser() { userId }: AuthenticatedSession, @Query() query: unknown): Promise<TrackListResponse> {
    const { limit, cursor } = pageOf(query);
    return toResponse(await found(() => this.catalog.recent(userId, { limit, cursor })));
  }

  @Put('recent/:trackId')
  @UseGuards(JsonBodyGuard)
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async played(@CurrentUser() { userId }: AuthenticatedSession, @Param('trackId') trackId: string, @Body() body: unknown): Promise<void> {
    if (!TrackPlayedRequestSchema.safeParse(body).success) throw new ApiErrorException('BAD_REQUEST');
    await found(() => this.catalog.played(userId, validId(trackId)));
  }

  @Get('liked')
  @Header('Cache-Control', 'no-store')
  async liked(@CurrentUser() { userId }: AuthenticatedSession, @Query() query: unknown): Promise<TrackListResponse> {
    const { limit, cursor } = pageOf(query);
    return toResponse(await found(() => this.catalog.liked(userId, { limit, cursor })));
  }

  @Put('liked/:trackId')
  @UseGuards(JsonBodyGuard)
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async setLiked(@CurrentUser() { userId }: AuthenticatedSession, @Param('trackId') trackId: string, @Body() body: unknown): Promise<void> {
    const parsed = SetLikeRequestSchema.safeParse(body);
    if (!parsed.success) throw new ApiErrorException('BAD_REQUEST');
    await found(() => this.catalog.setLiked(userId, validId(trackId), parsed.data.liked));
  }
}

function pageOf(query: unknown) {
  const parsed = TrackListQuerySchema.safeParse({ ...(query as object) });
  if (!parsed.success) throw new ApiErrorException('BAD_REQUEST');
  return { ...parsed.data, cursor: parsed.data.cursor ?? null };
}

/** A malformed id is simply not a track. */
export function validId(trackId: string): string {
  if (!TrackIdSchema.safeParse(trackId).success) throw new TrackNotFoundError();
  return trackId;
}

export async function found<T>(useCase: () => Promise<T>): Promise<T> {
  try {
    return await useCase();
  } catch (error) {
    if (error instanceof InvalidCursorError) throw new ApiErrorException('BAD_REQUEST');
    throw error instanceof TrackNotFoundError ? new ApiErrorException('NOT_FOUND') : error;
  }
}

function toResponse({ tracks, nextCursor }: TrackPage): TrackListResponse {
  return { tracks: tracks.map(toTrackDto), nextCursor };
}
