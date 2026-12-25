import type { LibraryPage, LibraryTrack, MusicLibraryPort } from '../../application/ports/music-library.port';
import { createTrack, type TrackId } from '../../domain/track';
import { demoCover } from './demo-cover';
import { DEMO_LIKED, DEMO_LYRICS, DEMO_RECENT, DEMO_TRACKS } from './demo-tracks';

export interface DemoMusicLibrary extends MusicLibraryPort {
  /** For the other demo adapters: these tracks in this order. */
  tracks(ids: readonly TrackId[]): readonly LibraryTrack[];
  /** How long each track "plays". */
  readonly durations: ReadonlyMap<string, number>;
}

/**
 * The demo library: an in-memory catalogue validated through the domain (MVP.md). No network, no audio; likes and plays
 * live until the reload. Wired only by app/composition/adapters.demo.ts in the demo build (rule F9).
 */
export function createDemoMusicLibrary(): DemoMusicLibrary {
  const catalogue = DEMO_TRACKS.map(({ cover, ...raw }, index) => {
    const track = createTrack({ ...raw, coverUrl: demoCover(cover, index + 1), hasLyrics: raw.id in DEMO_LYRICS });
    if (!track.ok) throw new Error(`Demo music data: invalid track ${raw.id} (${track.error}).`);
    return track.value;
  });
  const byId = new Map(catalogue.map((track) => [track.id, track]));
  let liked = [...DEMO_LIKED] as string[] as TrackId[];
  let recent = [...DEMO_RECENT] as string[] as TrackId[];

  const tracks = (ids: readonly TrackId[]): LibraryTrack[] =>
    ids.flatMap((id) => {
      const track = byId.get(id);
      return track ? [{ track, liked: liked.includes(id) }] : [];
    });
  const page = (ids: readonly TrackId[]): LibraryPage => ({ tracks: tracks(ids), nextCursor: null });

  return {
    durations: new Map(DEMO_TRACKS.map(({ id, durationMs }) => [id, durationMs])),
    tracks,
    search: async (query) => {
      const words = query.toLocaleLowerCase('uk').split(/\s+/).filter(Boolean);
      const matches = catalogue.filter(({ title, artists, genre = '' }) => {
        const text = `${title} ${artists.join(' ')} ${genre}`.toLocaleLowerCase('uk');
        return words.every((word) => text.includes(word));
      });
      return page(matches.map(({ id }) => id));
    },
    liked: async () => page(liked),
    recent: async () => page(recent),
    setLiked: async (id, on) => void (liked = [...(on ? [id] : []), ...liked.filter((one) => one !== id)]),
    recordPlayed: async (id) => void (recent = [id, ...recent.filter((one) => one !== id)]),
    lyrics: async (id) => {
      const lines = DEMO_LYRICS[id];
      return lines ? { synced: true, lines: lines.map(([seconds, text]) => ({ startMs: seconds * 1000, text })) } : null;
    },
  };
}
