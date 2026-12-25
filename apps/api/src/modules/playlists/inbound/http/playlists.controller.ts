import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  CreatePlaylistRequestSchema,
  MovePlaylistTrackRequestSchema,
  PlaylistIdSchema,
  PlaylistListQuerySchema,
  RenamePlaylistRequestSchema,
  SetPlaylistTrackRequestSchema,
  type PlaylistDetailsResponse,
  type PlaylistListResponse,
  type PlaylistSummaryDto,
} from '@riftroom/contracts';
import { ApiErrorException } from '../../../../platform/http/api-error.exception.js';
import { JsonBodyGuard } from '../../../../platform/http/json-body.guard.js';
import { CurrentUser } from '../../../../platform/http/session/current-user.decorator.js';
import { SessionGuard } from '../../../../platform/http/session/session.guard.js';
import type { AuthenticatedSession } from '../../../../shared/session-validator.js';
import { PlaylistsService } from '../../application/playlists.service.js';
import { InvalidPlaylistTitleError, PlaylistLimitError, PlaylistNotFoundError } from '../../domain/playlist.js';

/**
 * The caller's own playlists (packages/contracts/src/playlists.ts: PLAYLIST_ROUTES). Every route needs a valid session of
 * an active, verified account; 404 — no such playlist or track, or somebody else's; 409 — a limit is reached.
 */
@Controller('playlists')
@UseGuards(SessionGuard)
export class PlaylistsController {
  constructor(@Inject(PlaylistsService) private readonly playlists: PlaylistsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@CurrentUser() { userId }: AuthenticatedSession, @Query() query: unknown): Promise<PlaylistListResponse> {
    const { containing } = parsed(PlaylistListQuerySchema.safeParse({ ...(query as object) }));
    return { playlists: await answered(() => this.playlists.list(userId, containing ?? null)) };
  }

  @Post()
  @UseGuards(JsonBodyGuard)
  @Header('Cache-Control', 'no-store')
  create(@CurrentUser() { userId }: AuthenticatedSession, @Body() body: unknown): Promise<PlaylistSummaryDto> {
    const { title } = parsed(CreatePlaylistRequestSchema.safeParse(body));
    return answered(() => this.playlists.create(userId, title));
  }

  @Get(':playlistId')
  @Header('Cache-Control', 'no-store')
  details(@CurrentUser() { userId }: AuthenticatedSession, @Param('playlistId') playlistId: string): Promise<PlaylistDetailsResponse> {
    return answered(() => this.playlists.details(userId, validId(playlistId)));
  }

  @Patch(':playlistId')
  @UseGuards(JsonBodyGuard)
  @HttpCode(204)
  rename(@CurrentUser() { userId }: AuthenticatedSession, @Param('playlistId') playlistId: string, @Body() body: unknown): Promise<void> {
    const { title } = parsed(RenamePlaylistRequestSchema.safeParse(body));
    return answered(() => this.playlists.rename(userId, validId(playlistId), title));
  }

  /** No body to guard: a cross-site page cannot send DELETE without a CORS preflight, which the API never grants. */
  @Delete(':playlistId')
  @HttpCode(204)
  remove(@CurrentUser() { userId }: AuthenticatedSession, @Param('playlistId') playlistId: string): Promise<void> {
    return answered(() => this.playlists.remove(userId, validId(playlistId)));
  }

  @Put(':playlistId/tracks/:trackId')
  @UseGuards(JsonBodyGuard)
  @HttpCode(204)
  setTrack(@CurrentUser() { userId }: AuthenticatedSession, @Param('playlistId') playlistId: string, @Param('trackId') trackId: string, @Body() body: unknown): Promise<void> {
    const { included } = parsed(SetPlaylistTrackRequestSchema.safeParse(body));
    return answered(() => this.playlists.setTrack(userId, validId(playlistId), validId(trackId), included));
  }

  @Put(':playlistId/tracks/:trackId/position')
  @UseGuards(JsonBodyGuard)
  @HttpCode(204)
  moveTrack(@CurrentUser() { userId }: AuthenticatedSession, @Param('playlistId') playlistId: string, @Param('trackId') trackId: string, @Body() body: unknown): Promise<void> {
    const { before } = parsed(MovePlaylistTrackRequestSchema.safeParse(body));
    return answered(() => this.playlists.moveTrack(userId, validId(playlistId), validId(trackId), before));
  }
}

function parsed<T>(result: { success: true; data: T } | { success: false }): T {
  if (!result.success) throw new ApiErrorException('BAD_REQUEST');
  return result.data;
}

/** A malformed id is simply not a playlist (or a track). */
function validId(id: string): string {
  if (!PlaylistIdSchema.safeParse(id).success) throw new PlaylistNotFoundError();
  return id;
}

async function answered<T>(useCase: () => Promise<T>): Promise<T> {
  try {
    return await useCase();
  } catch (error) {
    if (error instanceof PlaylistNotFoundError) throw new ApiErrorException('NOT_FOUND');
    if (error instanceof PlaylistLimitError) throw new ApiErrorException('CONFLICT');
    throw error instanceof InvalidPlaylistTitleError ? new ApiErrorException('BAD_REQUEST') : error;
  }
}
