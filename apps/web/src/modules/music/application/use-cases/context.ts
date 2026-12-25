import type { PlaybackControlPort } from '../../../playback';
import type { Track, TrackId } from '../../domain/track';
import { MusicSignedOutError, type LibraryTrack, type MusicLibraryPort } from '../ports/music-library.port';
import type { PlaylistLibraryPort } from '../ports/playlist-library.port';
import type { MusicNote, MusicStore } from '../state/music-store';

export interface MusicUseCaseDeps {
  readonly library: MusicLibraryPort;
  readonly playlists: PlaylistLibraryPort;
  readonly controls: PlaybackControlPort;
  readonly store: MusicStore;
  /** The API says the session has ended: whoever owns the session reads it again. */
  readonly onSignedOut?: (() => void) | undefined;
}

/**
 * What the parts of the Music use cases share: whose data it is, and the tracks seen so far. Everything belongs to ONE
 * account — `owner()` taken before a request tells after it whether the answer still matters.
 */
export function createMusicContext({ store, onSignedOut }: MusicUseCaseDeps) {
  let account: string | null = null;
  let generation = 0;
  let disposed = false;
  let notes = 0;
  /** Every track seen in a list: the queue holds ids, the interface needs titles. */
  const known = new Map<string, Track>();
  const learnListeners = new Set<(tracks: readonly LibraryTrack[]) => void>();

  return {
    known,
    active: () => !disposed && account !== null,
    account: () => account,
    /** A new account, or none: answers to the previous one are not taken any more. */
    enter(next: string | null): void {
      account = next;
      generation += 1;
      known.clear();
    },
    leave(): void {
      disposed = true;
      generation += 1;
    },
    /** Whether the account that asked is still the one on the screen. */
    owner(): () => boolean {
      const mine = generation;
      return () => mine === generation && !disposed;
    },
    /** The tracks of an answer of the server. */
    learn(tracks: readonly LibraryTrack[]): Track[] {
      for (const { track } of tracks) known.set(track.id, track);
      for (const listener of learnListeners) listener(tracks);
      return tracks.map(({ track }) => track);
    },
    onLearned: (listener: (tracks: readonly LibraryTrack[]) => void) => void learnListeners.add(listener),
    knows: (id: TrackId) => known.has(id),
    failed(error: unknown): void {
      if (error instanceof MusicSignedOutError) onSignedOut?.();
    },
    signedOut: () => onSignedOut?.(),
    note(kind: MusicNote): void {
      notes += 1;
      store.setState({ note: { id: notes, kind } });
    },
  };
}

export type MusicContext = ReturnType<typeof createMusicContext>;
