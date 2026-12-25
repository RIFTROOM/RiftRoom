import { describe, expect, it, vi } from 'vitest';
import { createDemoMusicLibrary, loadLocalMusic, type DemoTrack } from '../infrastructure/demo';
import type { TrackId } from '../domain/track';

const song = (id: string, title: string, change: Partial<DemoTrack> = {}): DemoTrack => ({ id, title, artists: ['Suno'], durationMs: 1_000, audioUrl: `/local-music/${id}/audio`, mimeType: 'audio/mp4', lyrics: null, ...change });
const SONGS = [song('t1', 'Перша', { genre: 'Реп', lyrics: '[ar:Suno]\n[00:01.50]Раз\n[00:03]\n[00:04.250]Два' }), song('t2', 'Друга', { lyrics: '\nРаз\n\nДва\n' }), song('t3', 'Behind the Screen')];
const library = () => createDemoMusicLibrary({ load: async () => SONGS });
const id = (value: string) => value as TrackId;

describe('demo music library', () => {
  it('knows no music of its own: an empty folder is an empty library', async () => {
    const empty = createDemoMusicLibrary({ load: async () => [] });
    expect(await empty.search('', null)).toEqual({ tracks: [], nextCursor: null });
    expect(await empty.media('t1')).toBeNull();
  });

  it('finds by title, artist and genre in any order and case; remembers likes and plays until the reload', async () => {
    const music = library();
    const titles = async (query: string) => (await music.search(query, null)).tracks.map(({ track }) => track.title);
    expect(await titles('')).toEqual(['Перша', 'Друга', 'Behind the Screen']);
    expect(await titles('SUNO перша')).toEqual(['Перша']);
    expect(await titles('реп')).toEqual(['Перша']);
    expect(await titles('немає такого')).toEqual([]);
    await music.setLiked(id('t1'), true);
    await music.setLiked(id('t3'), true);
    await music.setLiked(id('t1'), false);
    expect((await music.liked(null)).tracks.map(({ track }) => track.id)).toEqual(['t3']);
    await music.recordPlayed(id('t2'));
    await music.recordPlayed(id('t1'));
    expect((await music.recent(null)).tracks.map(({ track }) => track.id)).toEqual(['t1', 't2']);
  });

  it('reads the text beside a song: LRC with its times, or plain lines', async () => {
    const music = library();
    expect(await music.lyrics(id('t1'))).toEqual({ synced: true, lines: [{ startMs: 1_500, text: 'Раз' }, { startMs: 3_000, text: '' }, { startMs: 4_250, text: 'Два' }] });
    expect(await music.lyrics(id('t2'))).toEqual({ synced: false, lines: ['Раз', '', 'Два'].map((text) => ({ startMs: null, text })) });
    expect(await music.lyrics(id('t3'))).toBeNull();
    expect((await music.tracks([id('t3'), id('t1')])).map(({ track }) => track.hasLyrics)).toEqual([undefined, true]);
  });

  it('is read once for the tab; a failure is not kept', async () => {
    const load = vi.fn<() => Promise<readonly DemoTrack[]>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(SONGS);
    const music = createDemoMusicLibrary({ load });
    await expect(music.search('', null)).rejects.toThrow('offline');
    expect((await music.search('', null)).tracks).toHaveLength(3);
    expect(await music.media('t2')).toEqual({ url: '/local-music/t2/audio', mimeType: 'audio/mp4' });
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('the local folder', () => {
  it('a server that does not offer it — a 404, or the page of the app instead — is an empty library', async () => {
    expect(await loadLocalMusic(async () => new Response(null, { status: 404 }))).toEqual([]);
    expect(await loadLocalMusic(async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }))).toEqual([]);
    expect(await loadLocalMusic(async () => Response.json({ songs: SONGS }))).toEqual(SONGS);
  });
});
