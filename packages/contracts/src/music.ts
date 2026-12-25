import { z } from 'zod';

/*
 * Music transport contracts (Stage 8, ADR-0004 §2): the catalogue, "liked" and how to play a track. The rest of the
 * app refers to a track only by its RIFTROOM id; provider ids stay on the server.
 */

/** Largest page of a track list. */
export const MUSIC_PAGE_LIMIT = 50;
export const MUSIC_DEFAULT_PAGE = 30;
/** Longer than any cursor the API gives out. */
export const MUSIC_CURSOR_MAX_LENGTH = 4096;
export const MUSIC_QUERY_MAX_LENGTH = 200;

/** Every route needs a signed-in, verified account: the catalogue is private to RIFTROOM's users. */
export const MUSIC_ROUTES = Object.freeze({
  /** GET ?query=&limit=&cursor= → TrackListResponse */
  tracks: '/api/music/tracks',
  /** GET → PlaybackDescriptor */
  playback: (trackId: string) => `/api/music/tracks/${trackId}/playback`,
  /** GET / HEAD, HTTP Range → the audio bytes (provider `local-audio`) */
  audio: (trackId: string) => `/api/music/tracks/${trackId}/audio`,
  /** GET → the cover image; `TrackDto.coverUrl` is this path with the version of the picture */
  cover: (trackId: string) => `/api/music/tracks/${trackId}/cover`,
  /** GET → TrackLyrics */
  lyrics: (trackId: string) => `/api/music/tracks/${trackId}/lyrics`,
  /** GET ?limit=&cursor= → TrackListResponse, newest like first */
  liked: '/api/music/liked',
  /** PUT {liked} → 204 */
  like: (trackId: string) => `/api/music/liked/${trackId}`,
  /** GET ?limit=&cursor= → TrackListResponse, each track once, last played first */
  recent: '/api/music/recent',
  /** PUT {} → 204: the caller has just started this track */
  played: (trackId: string) => `/api/music/recent/${trackId}`,
});

export const TrackIdSchema = z.uuid();

/** Which provider plays the track: the key of the browser's DriverRegistry. */
export const ProviderIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);

export const TrackSchema = z
  .object({
    id: TrackIdSchema,
    title: z.string().min(1),
    artists: z.array(z.string().min(1)).min(1),
    album: z.string().min(1).nullable(),
    /** null when the duration is not known. */
    durationMs: z.number().int().positive().nullable(),
    /** The credit line the licence asks to show, if any. */
    attribution: z.string().min(1).nullable(),
    genre: z.string().min(1).nullable(),
    /** A same-origin path that checks the session; it changes with the picture. null — the track has no cover. */
    coverUrl: z.string().regex(/^\/api\/music\/tracks\/[0-9a-f-]{36}\/cover\?v=[0-9a-f]{16}$/).nullable(),
    /** The track has a text (`MUSIC_ROUTES.lyrics`). */
    hasLyrics: z.boolean(),
    /** Whether the caller liked it. */
    liked: z.boolean(),
  })
  .strict();

/** Opaque: where the next page starts. Only a value the API has given out means anything. */
export const TrackCursorSchema = z.string().max(MUSIC_CURSOR_MAX_LENGTH).regex(/^[A-Za-z0-9_-]+$/);

export const TrackListQuerySchema = z
  .object({
    query: z.string().max(MUSIC_QUERY_MAX_LENGTH).default(''),
    limit: z.coerce.number().int().min(1).max(MUSIC_PAGE_LIMIT).default(MUSIC_DEFAULT_PAGE),
    cursor: TrackCursorSchema.optional(),
  })
  .strict();

export const TrackListResponseSchema = z
  .object({
    tracks: z.array(TrackSchema),
    /** The `cursor` of the next page; null on the last one. */
    nextCursor: TrackCursorSchema.nullable(),
  })
  .strict();

export const SetLikeRequestSchema = z.object({ liked: z.boolean() }).strict();
export const TrackPlayedRequestSchema = z.object({}).strict();

/** The text of a track, line by line; an empty line is a pause. */
export const TrackLyricsSchema = z
  .object({
    trackId: TrackIdSchema,
    /** Every line has a time; otherwise none has. */
    synced: z.boolean(),
    lines: z.array(z.object({ startMs: z.number().int().nonnegative().nullable(), text: z.string() }).strict()).min(1),
  })
  .strict();

/** What a provider can do — decides the controls and, later, whether a track may enter a room (MUS-6). */
export const ProviderCapabilitiesSchema = z
  .object({
    play: z.boolean(),
    pause: z.boolean(),
    seek: z.boolean(),
    positionReadable: z.boolean(),
    durationKnown: z.boolean(),
    rateAdjustable: z.boolean(),
    sync: z.enum(['precise', 'coarse', 'none']),
    requiresUserAccount: z.boolean(),
    backgroundPlayback: z.boolean(),
  })
  .strict();

/** How to play one track. No secret and no storage location: `url` is a same-origin path that checks the session. */
export const PlaybackDescriptorSchema = z
  .object({
    trackId: TrackIdSchema,
    provider: ProviderIdSchema,
    media: z.discriminatedUnion('kind', [
      z
        .object({
          kind: z.literal('stream'),
          url: z.string().min(1),
          mimeType: z.string().regex(/^audio\/[a-z0-9.+-]+$/),
          /** Epoch ms after which the URL must be resolved again; absent — it does not expire. */
          expiresAt: z.number().int().positive().optional(),
        })
        .strict(),
      z.object({ kind: z.literal('embed'), embedRef: z.string().min(1) }).strict(),
    ]),
    capabilities: ProviderCapabilitiesSchema,
  })
  .strict();

export type ProviderId = z.infer<typeof ProviderIdSchema>;
export type TrackDto = z.infer<typeof TrackSchema>;
export type TrackListQuery = z.infer<typeof TrackListQuerySchema>;
export type TrackListResponse = z.infer<typeof TrackListResponseSchema>;
export type TrackLyrics = z.infer<typeof TrackLyricsSchema>;
export type SetLikeRequest = z.infer<typeof SetLikeRequestSchema>;
export type ProviderCapabilities = z.infer<typeof ProviderCapabilitiesSchema>;
export type PlaybackDescriptor = z.infer<typeof PlaybackDescriptorSchema>;
