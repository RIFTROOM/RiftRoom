import type { LibraryPage, LibraryTrack, MusicLibraryPort } from '../../application/ports/music-library.port';
import { createTrack, type Track, type TrackId, type TrackInput } from '../../domain/track';
import { parseLyrics } from './lrc';

/** A song of the demo: what the page shows, and where its sound is. */
export interface DemoTrack extends Omit<TrackInput, 'hasLyrics' | 'attribution'> {
  readonly audioUrl: string;
  readonly mimeType: string;
  /** LRC or plain lines. */
  readonly lyrics: string | null;
}

export interface DemoMusicLibrary extends MusicLibraryPort {
  /** For the other demo adapters: these tracks in this order; without ids — the whole catalogue. */
  tracks(ids?: readonly TrackId[]): Promise<readonly LibraryTrack[]>;
  /** Where the sound of a track is; null — there is no such track. */
  media(id: string): Promise<{ readonly url: string; readonly mimeType: string } | null>;
}

export interface DemoMusicLibraryOptions {
  readonly load: () => Promise<readonly DemoTrack[]>;
  /** What the listener has already marked and heard (tests). */
  readonly liked?: readonly string[];
  readonly recent?: readonly string[];
}

/**
 * The library of the demo: the songs `load` gives, validated through the domain (MVP.md). There is no server behind it:
 * likes and plays live until the reload. Wired only by app/composition/adapters.demo.ts in the demo build (rule F9).
 */
export function createDemoMusicLibrary({ load, liked: startLiked = [], recent: startRecent = [] }: DemoMusicLibraryOptions): DemoMusicLibrary {
  let loaded: Promise<ReadonlyMap<string, { readonly track: Track; readonly source: DemoTrack }>> | undefined;
  let liked = [...startLiked] as TrackId[];
  let recent = [...startRecent] as TrackId[];

  const read = async () => {
    const entries = (await load()).map((source) => {
      const track = createTrack({ ...source, hasLyrics: source.lyrics !== null });
      if (!track.ok) throw new Error(`Demo music: invalid track ${source.title} (${track.error}).`);
      return [source.id, { track: track.value, source }] as const;
    });
    return new Map(entries);
  };
  // Once for the tab; a failure is not kept, so "try again" does try.
  const catalogue = () =>
    (loaded ??= read().catch((error: unknown) => {
      loaded = undefined;
      throw error;
    }));

  const tracks: DemoMusicLibrary['tracks'] = async (ids) => {
    const known = await catalogue();
    return [...(ids ?? known.keys())].flatMap((id): LibraryTrack[] => {
      const track = known.get(id)?.track;
      return track ? [{ track, liked: liked.includes(track.id) }] : [];
    });
  };
  const page = async (ids?: readonly TrackId[]): Promise<LibraryPage> => ({ tracks: await tracks(ids), nextCursor: null });

  return {
    tracks,
    media: async (id) => {
      const source = (await catalogue()).get(id)?.source;
      return source ? { url: source.audioUrl, mimeType: source.mimeType } : null;
    },
    search: async (query) => {
      const words = query.toLocaleLowerCase('uk').split(/\s+/).filter(Boolean);
      const matches = [...(await catalogue()).values()].filter(({ track: { title, artists, genre = '' } }) => {
        const text = `${title} ${artists.join(' ')} ${genre}`.toLocaleLowerCase('uk');
        return words.every((word) => text.includes(word));
      });
      return page(matches.map(({ track }) => track.id));
    },
    liked: () => page(liked),
    recent: () => page(recent),
    setLiked: async (id, on) => void (liked = [...(on ? [id] : []), ...liked.filter((one) => one !== id)]),
    recordPlayed: async (id) => void (recent = [id, ...recent.filter((one) => one !== id)]),
    lyrics: async (id) => {
      const text = (await catalogue()).get(id)?.source.lyrics;
      return text ? parseLyrics(text) : null;
    },
  };
}
