import { describe, expect, it, vi } from 'vitest';
import { MusicSignedOutError } from '../application/ports/music-library.port';
import { createHttpMusic, type MusicFetch } from '../infrastructure/http';
import type { TrackId } from '../domain/track';

const ID = '0196f0a4-6c1e-7cc0-9d55-3a1d2f0b8e11' as TrackId;
const dto = { id: ID, title: 'Дрон', artists: ['Synth'], album: null, genre: 'Ембієнт', durationMs: 90_000, attribution: 'Synth, CC BY 4.0', coverUrl: `/api/music/tracks/${ID}/cover?v=0123456789abcdef`, hasLyrics: true, liked: true };
const capabilities = { play: true, pause: true, seek: true, positionReadable: true, durationKnown: true, rateAdjustable: true, sync: 'precise', requiresUserAccount: false, backgroundPlayback: true };
const descriptor = { trackId: ID, provider: 'local-audio', media: { kind: 'stream', url: `/api/music/tracks/${ID}/audio`, mimeType: 'audio/wav' }, capabilities };
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });

function setup(answer: () => Response | Promise<Response>, baseUrl?: string) {
  const fetch = vi.fn<MusicFetch>(async () => answer());
  return { fetch, ...createHttpMusic({ fetch, ...(baseUrl === undefined ? {} : { baseUrl }) }) };
}
const signal = new AbortController().signal;

describe('HTTP music library', () => {
  it('search: same-origin, the cookie only, the query encoded', async () => {
    const { fetch, library } = setup(() => json(200, { tracks: [dto], nextCursor: 'bmV4dA' }));
    const page = await library.search('дрон & 100%', 'WyJhIl0');
    expect(page).toEqual({ tracks: [{ track: { id: ID, title: 'Дрон', artists: ['Synth'], genre: 'Ембієнт', durationMs: 90_000, attribution: 'Synth, CC BY 4.0', coverUrl: dto.coverUrl, hasLyrics: true }, liked: true }], nextCursor: 'bmV4dA' });
    const [url, init] = fetch.mock.lastCall!;
    expect(new URL(url, 'http://x').searchParams.get('query')).toBe('дрон & 100%');
    expect(new URL(url, 'http://x').searchParams.get('cursor')).toBe('WyJhIl0');
    expect(init).toMatchObject({ method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
  });

  it('a like is a PUT with the state; 401 is "signed out", anything unexpected an error', async () => {
    const { fetch, library } = setup(() => json(204));
    await library.setLiked(ID, true);
    expect(fetch.mock.lastCall).toMatchObject([`/api/music/liked/${ID}`, { method: 'PUT', body: '{"liked":true}' }]);
    for (const call of [(l: typeof library) => l.search('', null), (l: typeof library) => l.liked(null), (l: typeof library) => l.setLiked(ID, true)]) {
      await expect(call(setup(() => json(401)).library)).rejects.toBeInstanceOf(MusicSignedOutError);
      await expect(call(setup(() => json(503)).library)).rejects.toThrow('HTTP 503');
    }
    await expect(setup(() => json(200, { tracks: [{ ...dto, storageKey: 'x' }], nextCursor: null })).library.liked(null)).rejects.toThrow();
  });
});

describe('HTTP covers, texts and history', () => {
  it('a cover is on the same base as the API', async () => {
    const { library } = setup(() => json(200, { tracks: [dto], nextCursor: null }), 'http://api.test');
    expect((await library.recent(null)).tracks[0]!.track.coverUrl).toBe(`http://api.test${dto.coverUrl}`);
  });

  it('a text comes with its times; 404 — there is none', async () => {
    const lines = [{ startMs: 1_000, text: 'Рядок' }];
    const { fetch, library } = setup(() => json(200, { trackId: ID, synced: true, lines }));
    expect(await library.lyrics(ID)).toEqual({ synced: true, lines });
    expect(fetch.mock.lastCall![0]).toBe(`/api/music/tracks/${ID}/lyrics`);
    expect(await setup(() => json(404, {})).library.lyrics(ID)).toBeNull();
    await expect(setup(() => json(401)).library.lyrics(ID)).rejects.toBeInstanceOf(MusicSignedOutError);
  });

  it('a play is a PUT; its failure is an error for the caller to drop', async () => {
    const { fetch, library } = setup(() => json(204));
    await library.recordPlayed(ID);
    expect(fetch.mock.lastCall).toMatchObject([`/api/music/recent/${ID}`, { method: 'PUT', body: '{}' }]);
    await expect(setup(() => json(503)).library.recordPlayed(ID)).rejects.toThrow('HTTP 503');
  });
});

describe('HTTP playback resolver', () => {
  it('gives the descriptor of the API, its address on the same base', async () => {
    expect(await setup(() => json(200, descriptor)).resolver.resolve(ID, { signal })).toEqual(descriptor);
    expect((await setup(() => json(200, descriptor), 'http://api.test').resolver.resolve(ID, { signal })).media).toMatchObject({ url: `http://api.test/api/music/tracks/${ID}/audio` });
  });

  it.each([
    [401, 'signed-out'],
    [404, 'unavailable'],
    [503, 'network'],
    [200, 'network'], // not a descriptor
  ])('HTTP %i is `%s`', async (status, code) => {
    await expect(setup(() => json(status, {})).resolver.resolve(ID, { signal })).rejects.toMatchObject({ code });
  });

  it('no answer at all is `network`', async () => {
    await expect(setup(() => Promise.reject(new TypeError('Failed to fetch'))).resolver.resolve(ID, { signal })).rejects.toMatchObject({ code: 'network' });
  });
});
