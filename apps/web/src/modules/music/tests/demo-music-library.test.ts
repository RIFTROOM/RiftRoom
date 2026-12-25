import { describe, expect, it } from 'vitest';
import { createDemoMusicLibrary, DEMO_START } from '../infrastructure/demo';
import type { TrackId } from '../domain/track';

describe('demo music library', () => {
  it('starts the demo with "Midnight Echo" and three tracks after it', () => {
    const { tracks } = createDemoMusicLibrary();
    const queue = tracks(DEMO_START.trackIds as unknown as TrackId[]).map(({ track }) => track);
    expect(queue.map(({ title }) => title)).toEqual(['Midnight Echo', 'Northern Lights', 'Тиша над Дніпром', 'Low Tide']);
    expect(queue[0]).toMatchObject({ id: 't1', artists: ['Ambient Session'], durationMs: 381_000, hasLyrics: true });
  });

  it('asks the network for nothing: covers are drawn inline', () => {
    const { tracks, durations } = createDemoMusicLibrary();
    const all = tracks([...durations.keys()] as TrackId[]);
    expect(all).toHaveLength(8);
    for (const { track } of all) expect(track.coverUrl).toMatch(/^data:image\/svg\+xml,/);
    expect(new Set(all.map(({ track }) => track.coverUrl)).size).toBe(8);
  });

  it('finds by title, artist and genre in any order and case; remembers likes and plays until the reload', async () => {
    const library = createDemoMusicLibrary();
    const titles = async (query: string) => (await library.search(query, null)).tracks.map(({ track }) => track.title);
    expect(await titles('ДНІПРОМ тиша')).toEqual(['Тиша над Дніпром']);
    expect(await titles('glasshouse')).toEqual(['Northern Lights', 'Скляне місто']);
    expect(await titles('немає такого')).toEqual([]);
    await library.setLiked('t1' as TrackId, true);
    await library.setLiked('t3' as TrackId, false);
    expect((await library.liked(null)).tracks.map(({ track }) => track.id)).toEqual(['t1', 't5']);
    await library.recordPlayed('t2' as TrackId);
    expect((await library.recent(null)).tracks.map(({ track }) => track.id)).toEqual(['t2', 't1', 't6']);
    expect(await library.lyrics('t2' as TrackId)).toBeNull();
    expect((await library.lyrics('t1' as TrackId))?.synced).toBe(true);
  });
});
