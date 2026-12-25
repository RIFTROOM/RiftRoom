import { MUSIC_PAGE_LIMIT, MUSIC_ROUTES, PlaybackDescriptorSchema, TrackListResponseSchema, TrackLyricsSchema, type TrackDto } from '@riftroom/contracts';
import { PlaybackError, type PlaybackResolver } from '../../../playback';
import { MusicSignedOutError, type LibraryCallOptions, type LibraryPage, type MusicLibraryPort } from '../../application/ports/music-library.port';
import { createTrack } from '../../domain/track';

/** The network as the adapter needs it (structural: the module does not import `platform/`, rule F4). */
export type MusicFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface HttpMusicOptions {
  readonly fetch: MusicFetch;
  /** Empty: same origin (`/api/...`). */
  readonly baseUrl?: string;
}

/** An answer that has not come by then is "try again", not an endless wait. */
const TIMEOUT_MS = 15_000;

export class UnexpectedMusicResponseError extends Error {
  constructor(readonly status: number) {
    super(`Unexpected music API answer (HTTP ${status}).`);
    this.name = 'UnexpectedMusicResponseError';
  }
}

/**
 * The library and the PlaybackResolver over the RIFTROOM API (Stage 8.2) — wired only by the local opt-in composition.
 * Same-origin, the session is the HttpOnly cookie; every answer is checked against the Zod contracts.
 */
export function createHttpMusic({ fetch, baseUrl = '' }: HttpMusicOptions): { library: MusicLibraryPort; resolver: PlaybackResolver } {
  function call(path: string, { method = 'GET', body, signal }: { method?: 'GET' | 'PUT'; body?: unknown } & LibraryCallOptions = {}): Promise<Response> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    return fetch(`${baseUrl}${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  }

  async function list(path: string, query: Record<string, string>, options?: LibraryCallOptions): Promise<LibraryPage> {
    const response = await call(`${path}?${new URLSearchParams({ limit: String(MUSIC_PAGE_LIMIT), ...query })}`, options);
    if (response.status === 401) throw new MusicSignedOutError();
    if (response.status !== 200) throw new UnexpectedMusicResponseError(response.status);
    const { tracks, nextCursor } = TrackListResponseSchema.parse(await response.json());
    return { tracks: tracks.map((dto) => toLibraryTrack(dto, baseUrl)), nextCursor };
  }

  return {
    library: {
      recent: (cursor, options) => list(MUSIC_ROUTES.recent, cursor === null ? {} : { cursor }, options),
      async recordPlayed(trackId) {
        const response = await call(MUSIC_ROUTES.played(encodeURIComponent(trackId)), { method: 'PUT', body: {} });
        if (response.status === 401) throw new MusicSignedOutError();
        if (response.status !== 204) throw new UnexpectedMusicResponseError(response.status);
      },
      async lyrics(trackId, options) {
        const response = await call(MUSIC_ROUTES.lyrics(encodeURIComponent(trackId)), options);
        if (response.status === 401) throw new MusicSignedOutError();
        if (response.status === 404) return null;
        if (response.status !== 200) throw new UnexpectedMusicResponseError(response.status);
        const { synced, lines } = TrackLyricsSchema.parse(await response.json());
        return { synced, lines };
      },
      search: (query, cursor, options) => list(MUSIC_ROUTES.tracks, { ...(query === '' ? {} : { query }), ...(cursor === null ? {} : { cursor }) }, options),
      liked: (cursor, options) => list(MUSIC_ROUTES.liked, cursor === null ? {} : { cursor }, options),
      async setLiked(trackId, liked) {
        const response = await call(MUSIC_ROUTES.like(encodeURIComponent(trackId)), { method: 'PUT', body: { liked } });
        if (response.status === 401) throw new MusicSignedOutError();
        if (response.status !== 204) throw new UnexpectedMusicResponseError(response.status);
      },
    },
    resolver: {
      async resolve(trackId, { signal }) {
        let response: Response;
        try {
          response = await call(MUSIC_ROUTES.playback(encodeURIComponent(trackId)), { signal });
        } catch {
          throw new PlaybackError('network');
        }
        if (response.status === 401) throw new PlaybackError('signed-out');
        if (response.status === 404) throw new PlaybackError('unavailable');
        const parsed = response.status === 200 ? PlaybackDescriptorSchema.safeParse(await response.json().catch(() => null)) : null;
        if (!parsed?.success) throw new PlaybackError('network');
        const { media } = parsed.data;
        // A path of the API itself; with a separate API origin it is resolved against that.
        return media.kind === 'stream' ? { ...parsed.data, media: { ...media, url: `${baseUrl}${media.url}` } } : parsed.data;
      },
    },
  };
}

function toLibraryTrack({ liked, coverUrl, ...dto }: TrackDto, baseUrl: string): LibraryPage['tracks'][number] {
  const track = createTrack({ ...dto, coverUrl: coverUrl && `${baseUrl}${coverUrl}` });
  if (!track.ok) throw new UnexpectedMusicResponseError(200);
  return { track: track.value, liked };
}
