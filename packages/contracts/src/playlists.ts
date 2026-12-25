import { z } from 'zod';
import { TrackIdSchema, TrackSchema } from './music.js';

/*
 * Playlists transport contracts: a listener's own playlists (ROADMAP Stage 11.1–11.2; collaborators come later).
 * Somebody else's playlist is the same 404 as one that does not exist.
 */
export const PLAYLIST_TITLE_MAX_LENGTH = 80;
export const PLAYLISTS_PER_USER = 200;
/** The same as the longest listening queue. */
export const PLAYLIST_TRACK_LIMIT = 500;

/** Every route needs a signed-in, verified account. */
export const PLAYLIST_ROUTES = Object.freeze({
  /** GET ?containing= → PlaylistListResponse, last changed first · POST {title} → 201 PlaylistSummary */
  list: '/api/playlists',
  /** GET → PlaylistDetailsResponse · PATCH {title} → 204 · DELETE → 204 */
  playlist: (playlistId: string) => `/api/playlists/${playlistId}`,
  /** PUT {included} → 204, idempotent: a playlist holds a track once */
  track: (playlistId: string, trackId: string) => `/api/playlists/${playlistId}/tracks/${trackId}`,
  /** PUT {before} → 204: the track goes right before that one; null — to the end */
  position: (playlistId: string, trackId: string) => `/api/playlists/${playlistId}/tracks/${trackId}/position`,
});

export const PlaylistIdSchema = z.uuid();
/** The domain also folds white space, so the stored title may be shorter. */
const TitleSchema = z.string().trim().min(1).max(PLAYLIST_TITLE_MAX_LENGTH);

export const PlaylistSummarySchema = z
  .object({
    id: PlaylistIdSchema,
    title: z.string().min(1).max(PLAYLIST_TITLE_MAX_LENGTH),
    trackCount: z.number().int().nonnegative(),
    /** The cover of its first track, if that one has any. */
    coverUrl: TrackSchema.shape.coverUrl,
    /** Whether it holds the track of `?containing=`; null when nothing was asked. */
    contains: z.boolean().nullable(),
  })
  .strict();

export const PlaylistListQuerySchema = z.object({ containing: TrackIdSchema.optional() }).strict();
export const PlaylistListResponseSchema = z.object({ playlists: z.array(PlaylistSummarySchema).max(PLAYLISTS_PER_USER) }).strict();

export const PlaylistDetailsResponseSchema = z
  .object({
    id: PlaylistIdSchema,
    title: PlaylistSummarySchema.shape.title,
    /** In the listener's order; tracks that are not available now are left out. */
    tracks: z.array(TrackSchema).max(PLAYLIST_TRACK_LIMIT),
  })
  .strict();

export const CreatePlaylistRequestSchema = z.object({ title: TitleSchema }).strict();
export const RenamePlaylistRequestSchema = CreatePlaylistRequestSchema;
export const SetPlaylistTrackRequestSchema = z.object({ included: z.boolean() }).strict();
export const MovePlaylistTrackRequestSchema = z.object({ before: TrackIdSchema.nullable() }).strict();

export type PlaylistSummaryDto = z.infer<typeof PlaylistSummarySchema>;
export type PlaylistListResponse = z.infer<typeof PlaylistListResponseSchema>;
export type PlaylistDetailsResponse = z.infer<typeof PlaylistDetailsResponseSchema>;
