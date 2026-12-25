import type { TrackDto } from '@riftroom/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createTrack, MusicSignedOutError, PlaylistLimitReachedError, type LibraryTrack, type TrackId } from '../../music';
import { createDemoPlaylists } from '../infrastructure/demo';
import { createHttpPlaylists, type PlaylistsFetch } from '../infrastructure/http';
import { describePlaylistLibraryContract } from './playlist-library.contract';

const uuid = (last: number) => `0196f0a4-6c1e-7cc0-9d55-${String(last).padStart(12, '0')}`;
const cover = (id: string) => `/api/music/tracks/${id}/cover?v=0123456789abcdef`;
const dto = (id: string): TrackDto => ({ id, title: `Трек ${id}`, artists: ['Synth'], album: null, genre: null, durationMs: 1_000, attribution: null, coverUrl: cover(id), hasLyrics: false, liked: false });
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });

/** The API of playlists in memory, as strict about its routes as the real one. */
function fakeApi(): PlaylistsFetch {
  let playlists: { id: string; title: string; trackIds: string[] }[] = [];
  let created = 100;
  return async (input, { method, body }) => {
    const url = new URL(input, 'http://x');
    const [, , , id, , trackId, position] = url.pathname.split('/');
    const sent = typeof body === 'string' ? (JSON.parse(body) as Record<string, unknown>) : {};
    const summary = ({ trackIds, ...rest }: (typeof playlists)[number], containing: string | null) => ({
      ...rest,
      trackCount: trackIds.length,
      coverUrl: trackIds[0] ? cover(trackIds[0]) : null,
      contains: containing === null ? null : trackIds.includes(containing),
    });
    if (!id) {
      if (method === 'GET') return json(200, { playlists: playlists.map((one) => summary(one, url.searchParams.get('containing'))) });
      created += 1;
      const playlist = { id: uuid(created), title: String(sent['title']), trackIds: [] };
      playlists = [playlist, ...playlists];
      return json(201, summary(playlist, null));
    }
    const playlist = playlists.find((one) => one.id === id);
    if (!playlist) return json(404, { error: { code: 'NOT_FOUND', message: 'x' } });
    if (position) {
      const rest = playlist.trackIds.filter((one) => one !== trackId);
      playlist.trackIds = rest.toSpliced(sent['before'] === null ? rest.length : rest.indexOf(String(sent['before'])), 0, trackId!);
    } else if (trackId) {
      if (!sent['included']) playlist.trackIds = playlist.trackIds.filter((one) => one !== trackId);
      else if (!playlist.trackIds.includes(trackId)) playlist.trackIds.push(trackId);
    } else if (method === 'GET') return json(200, { id, title: playlist.title, tracks: playlist.trackIds.map(dto) });
    else if (method === 'PATCH') playlist.title = String(sent['title']);
    else playlists = playlists.filter((one) => one !== playlist);
    return json(204);
  };
}

const demoTracks = async (ids: readonly TrackId[]): Promise<LibraryTrack[]> =>
  ids.flatMap((id) => {
    const track = createTrack({ id, title: id, artists: ['A'], durationMs: 1 });
    return track.ok ? [{ track: track.value, liked: false }] : [];
  });

describePlaylistLibraryContract('demo', () => ({ port: createDemoPlaylists(demoTracks), tracks: ['t1', 't2', 't3'] as unknown as [TrackId, TrackId, TrackId] }));
describePlaylistLibraryContract('HTTP', () => ({ port: createHttpPlaylists({ fetch: fakeApi() }), tracks: [uuid(1), uuid(2), uuid(3)] as unknown as [TrackId, TrackId, TrackId] }));

const answer = (response: () => Response, baseUrl = '') => {
  const fetch = vi.fn<PlaylistsFetch>(async () => response());
  return { fetch, port: createHttpPlaylists({ fetch, baseUrl }) };
};

describe('HTTP playlists', () => {

  it('same-origin with the cookie only; covers on the same base', async () => {
    const { fetch, port } = answer(() => json(200, { playlists: [{ id: uuid(9), title: 'Вечір', trackCount: 1, coverUrl: cover(uuid(1)), contains: true }] }), 'http://api.test');
    expect(await port.list(uuid(1) as TrackId)).toMatchObject([{ coverUrl: `http://api.test${cover(uuid(1))}`, contains: true }]);
    expect(fetch.mock.lastCall).toMatchObject([`http://api.test/api/playlists?containing=${uuid(1)}`, { method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error' }]);
  });

  it('401 is "signed out", 409 is "no more room", anything unexpected an error', async () => {
    await expect(answer(() => json(401)).port.create('x')).rejects.toBeInstanceOf(MusicSignedOutError);
    await expect(answer(() => json(409)).port.create('x')).rejects.toBeInstanceOf(PlaylistLimitReachedError);
    await expect(answer(() => json(503)).port.rename(uuid(9), 'x')).rejects.toThrow('HTTP 503');
    await expect(answer(() => json(404)).port.remove(uuid(9))).rejects.toThrow('HTTP 404');
    await expect(answer(() => json(200, { playlists: [{ id: 'x' }] })).port.list(null)).rejects.toThrow();
  });
});
