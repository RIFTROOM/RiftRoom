import { PLAYLIST_ROUTES, PlaylistDetailsResponseSchema, PlaylistListResponseSchema, PlaylistSummarySchema, type TrackDto } from '@riftroom/contracts';
import { createTrack, MusicSignedOutError, PlaylistLimitReachedError, type LibraryTrack, type PlaylistLibraryPort } from '../../../music';

/** The network as the adapter needs it (structural: the module does not import `platform/`, rule F4). */
export type PlaylistsFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface HttpPlaylistsOptions {
  readonly fetch: PlaylistsFetch;
  /** Empty: same origin (`/api/...`). */
  readonly baseUrl?: string;
}

/** An answer that has not come by then is "try again", not an endless wait. */
const TIMEOUT_MS = 15_000;

export class UnexpectedPlaylistsResponseError extends Error {
  constructor(readonly status: number) {
    super(`Unexpected playlists API answer (HTTP ${status}).`);
    this.name = 'UnexpectedPlaylistsResponseError';
  }
}

const one = (id: string) => PLAYLIST_ROUTES.playlist(encodeURIComponent(id));
const trackOf = (id: string, trackId: string) => PLAYLIST_ROUTES.track(encodeURIComponent(id), encodeURIComponent(trackId));

/** The account's playlists over the RIFTROOM API: same-origin, the session is the HttpOnly cookie, every answer checked. */
export function createHttpPlaylists({ fetch, baseUrl = '' }: HttpPlaylistsOptions): PlaylistLibraryPort {
  /** Answers with one of the expected statuses, or throws what the port promises. */
  async function call(
    path: string,
    expected: readonly number[],
    { method = 'GET', body, signal }: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal | undefined } = {},
  ): Promise<Response> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (expected.includes(response.status)) return response;
    if (response.status === 401) throw new MusicSignedOutError();
    if (response.status === 409) throw new PlaylistLimitReachedError();
    throw new UnexpectedPlaylistsResponseError(response.status);
  }

  const picture = (url: string | null) => (url === null ? null : `${baseUrl}${url}`);
  function toLibraryTrack({ liked, coverUrl, ...dto }: TrackDto): LibraryTrack {
    const track = createTrack({ ...dto, coverUrl: picture(coverUrl) });
    if (!track.ok) throw new UnexpectedPlaylistsResponseError(200);
    return { track: track.value, liked };
  }


  return {
    async list(containing, { signal } = {}) {
      const query = containing === null ? '' : `?${new URLSearchParams({ containing })}`;
      const { playlists } = PlaylistListResponseSchema.parse(await (await call(`${PLAYLIST_ROUTES.list}${query}`, [200], { signal })).json());
      return playlists.map((playlist) => ({ ...playlist, coverUrl: picture(playlist.coverUrl) }));
    },
    async open(id, { signal } = {}) {
      const response = await call(one(id), [200, 404], { signal });
      if (response.status === 404) return null;
      const { title, tracks } = PlaylistDetailsResponseSchema.parse(await response.json());
      return { id, title, tracks: tracks.map(toLibraryTrack) };
    },
    async create(title) {
      return PlaylistSummarySchema.parse(await (await call(PLAYLIST_ROUTES.list, [201], { method: 'POST', body: { title } })).json());
    },
    async rename(id, title) {
      await call(one(id), [204], { method: 'PATCH', body: { title } });
    },
    async remove(id) {
      await call(one(id), [204], { method: 'DELETE' });
    },
    async setTrack(id, trackId, included) {
      await call(trackOf(id, trackId), [204], { method: 'PUT', body: { included } });
    },
    async moveTrack(id, trackId, before) {
      await call(PLAYLIST_ROUTES.position(encodeURIComponent(id), encodeURIComponent(trackId)), [204], { method: 'PUT', body: { before } });
    },
  };
}
