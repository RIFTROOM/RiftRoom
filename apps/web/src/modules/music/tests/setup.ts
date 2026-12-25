import { vi } from 'vitest';

import type { LibraryPage, MusicLibraryPort } from '../application/ports/music-library.port';
import type { PlaylistLibraryPort, PlaylistSummary } from '../application/ports/playlist-library.port';
import type { ShelfName } from '../application/state/music-store';
import { createTrack, type Track, type TrackId, type TrackInput } from '../domain/track';
import { createMusicModule } from '../music.module';
import { createFakeControls } from './fake-controls';
import { createFakeSound } from './fake-sound';

export const track = (id: string, more: Partial<TrackInput> = {}): Track => {
  const result = createTrack({ id, title: `Трек ${id}`, artists: ['Synth'], durationMs: 30_000, ...more });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

/** One track per letter: 'abc' — tracks a, b and c. */
export const page = (ids: string, { liked = '', nextCursor = null as string | null, more = {} as Partial<TrackInput> } = {}): LibraryPage => ({
  tracks: [...ids].map((id) => ({ track: track(id, more), liked: liked.includes(id) })),
  nextCursor,
});
export const id = (raw: string) => raw as TrackId;
export const ids = (raw: string) => [...raw] as TrackId[];
export const summary = (playlistId: string, more: Partial<PlaylistSummary> = {}): PlaylistSummary => ({ id: playlistId, title: `Список ${playlistId}`, trackCount: 0, coverUrl: null, contains: null, ...more });

/** The Music module over stand-ins: a catalogue of a, b and c, where b is liked and c was played. */
export function setup() {
  const library = {
    search: vi.fn<MusicLibraryPort['search']>(async () => page('abc', { liked: 'b' })),
    liked: vi.fn<MusicLibraryPort['liked']>(async () => page('b', { liked: 'b' })),
    setLiked: vi.fn<MusicLibraryPort['setLiked']>(async () => undefined),
    recent: vi.fn<MusicLibraryPort['recent']>(async () => page('c')),
    recordPlayed: vi.fn<MusicLibraryPort['recordPlayed']>(async () => undefined),
    lyrics: vi.fn<MusicLibraryPort['lyrics']>(async () => ({ synced: true, lines: [{ startMs: 0, text: 'Перший' }] })),
  };
  const playlists = {
    list: vi.fn<PlaylistLibraryPort['list']>(async () => [summary('p1')]),
    open: vi.fn<PlaylistLibraryPort['open']>(async (playlistId) => ({ id: playlistId, title: 'Вечір', tracks: page('abc').tracks })),
    create: vi.fn<PlaylistLibraryPort['create']>(async (title) => summary('p2', { title })),
    rename: vi.fn<PlaylistLibraryPort['rename']>(async () => undefined),
    remove: vi.fn<PlaylistLibraryPort['remove']>(async () => undefined),
    setTrack: vi.fn<PlaylistLibraryPort['setTrack']>(async () => undefined),
    moveTrack: vi.fn<PlaylistLibraryPort['moveTrack']>(async () => undefined),
  };
  const onSignedOut = vi.fn();
  const controls = createFakeControls();
  const sound = createFakeSound();
  const music = createMusicModule({ library, playlists, controls, sound, onSignedOut });
  const shown = (name: ShelfName) => music.store.getState().shelves[name].tracks.map((item) => item.id).join('');
  const queued = () => music.store.getState().queue.items.map((item) => item.track.id).join('');
  return { library, playlists, onSignedOut, controls, sound, music, use: music.useCases, shown, queued, state: music.store.getState };
}

export const settle = () => vi.advanceTimersByTimeAsync(0);
