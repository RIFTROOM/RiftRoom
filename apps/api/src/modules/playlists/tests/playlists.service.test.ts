import { PLAYLIST_TRACK_LIMIT, PLAYLISTS_PER_USER, type TrackDto } from '@riftroom/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { PlaylistsService } from '../application/playlists.service.js';
import { InvalidPlaylistTitleError, normalizeTitle, PlaylistLimitError, PlaylistNotFoundError } from '../domain/playlist.js';
import { createInMemoryPlaylistRepository } from './in-memory-playlist.repository.js';

const track = (id: string): TrackDto => ({
  id,
  title: `Track ${id}`,
  artists: ['Synth'],
  album: null,
  durationMs: 1000,
  attribution: null,
  genre: null,
  coverUrl: id === 'b' ? '/cover-b' : null,
  hasLyrics: false,
  liked: false,
});

function setup() {
  let time = 0;
  let id = 0;
  const withdrawn = new Set<string>();
  const service = new PlaylistsService(
    createInMemoryPlaylistRepository(),
    { getTracks: async (_user, ids) => ids.filter((one) => one !== 'unknown' && !withdrawn.has(one)).map(track) },
    { run: (work) => work() },
    { next: () => `p${(id += 1)}` },
    { now: () => new Date((time += 1)) },
  );
  return { service, withdrawn };
}

describe('PlaylistsService', () => {
  let service: PlaylistsService;
  let withdrawn: Set<string>;
  beforeEach(() => ({ service, withdrawn } = setup()));
  const tracksOf = async (id: string) => (await service.details('ann', id)).tracks.map((one) => one.id).join('');

  it('adds, moves and removes tracks; adding twice keeps the place', async () => {
    const { id } = await service.create('ann', '  Вечір \n вдома ');
    expect((await service.details('ann', id)).title).toBe('Вечір вдома');
    for (const one of ['a', 'b', 'c', 'a']) await service.setTrack('ann', id, one, true);
    expect(await tracksOf(id)).toBe('abc');
    await service.moveTrack('ann', id, 'c', 'a');
    expect(await tracksOf(id)).toBe('cab');
    await service.moveTrack('ann', id, 'c', 'b');
    expect(await tracksOf(id)).toBe('acb');
    await service.moveTrack('ann', id, 'a', null);
    expect(await tracksOf(id)).toBe('cba');
    await service.moveTrack('ann', id, 'c', 'c');
    await service.setTrack('ann', id, 'c', false);
    await service.setTrack('ann', id, 'c', false);
    expect(await tracksOf(id)).toBe('ba');
  });

  it('lists the last changed first, with the cover of the first track and whether a track is inside', async () => {
    const first = await service.create('ann', 'Перший');
    const second = await service.create('ann', 'Другий');
    await service.setTrack('ann', first.id, 'b', true);
    expect(await service.list('ann', 'b')).toEqual([
      { id: first.id, title: 'Перший', trackCount: 1, coverUrl: '/cover-b', contains: true },
      { id: second.id, title: 'Другий', trackCount: 0, coverUrl: null, contains: false },
    ]);
    expect((await service.list('ann', null)).map(({ contains }) => contains)).toEqual([null, null]);
  });

  it('a withdrawn track is not shown, and comes back to its place', async () => {
    const { id } = await service.create('ann', 'x');
    for (const one of ['a', 'b', 'c']) await service.setTrack('ann', id, one, true);
    withdrawn.add('b');
    expect(await tracksOf(id)).toBe('ac');
    withdrawn.delete('b');
    expect(await tracksOf(id)).toBe('abc');
  });

  it("somebody else's playlist does not exist, whatever is asked of it", async () => {
    const { id } = await service.create('ann', 'x');
    await service.setTrack('ann', id, 'a', true);
    for (const attempt of [
      () => service.details('bob', id),
      () => service.rename('bob', id, 'y'),
      () => service.setTrack('bob', id, 'b', true),
      () => service.moveTrack('bob', id, 'a', null),
      () => service.remove('bob', id),
    ]) {
      await expect(attempt()).rejects.toThrow(PlaylistNotFoundError);
    }
    expect(await service.list('bob', 'a')).toEqual([]);
    expect(await tracksOf(id)).toBe('a');
  });

  it('refuses unknown tracks, bad titles and going past the limits', async () => {
    const { id } = await service.create('ann', 'x');
    await expect(service.setTrack('ann', id, 'unknown', true)).rejects.toThrow(PlaylistNotFoundError);
    await expect(service.moveTrack('ann', id, 'a', null)).rejects.toThrow(PlaylistNotFoundError);
    for (const title of ['', ' \t', 'я'.repeat(81)]) expect(() => normalizeTitle(title)).toThrow(InvalidPlaylistTitleError);
    for (let index = 0; index < PLAYLIST_TRACK_LIMIT; index += 1) await service.setTrack('ann', id, `t${index}`, true);
    await expect(service.setTrack('ann', id, 'a', true)).rejects.toThrow(PlaylistLimitError);
    await service.setTrack('ann', id, 't0', true); // already there: not one more
    for (let index = 1; index < PLAYLISTS_PER_USER; index += 1) await service.create('ann', 'x');
    await expect(service.create('ann', 'x')).rejects.toThrow(PlaylistLimitError);
  });
});
