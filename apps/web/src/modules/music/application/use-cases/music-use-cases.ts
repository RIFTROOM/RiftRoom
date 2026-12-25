import { EMPTY_MUSIC } from '../state/music-store';
import { createMusicContext, type MusicUseCaseDeps } from './context';
import { createLibraryUseCases } from './library-use-cases';
import { createPlayerUseCases } from './player-use-cases';
import { createPlaylistUseCases } from './playlist-use-cases';

/**
 * The Music use cases: the library, the account's playlists and the player over one store. Everything belongs to ONE
 * account: `setAccount` with another one, or none, stops the sound and forgets the lists — a late answer for the previous
 * account is dropped. They know the ports and the store only — no React, no router, no Dock / Stage placement.
 */
export function createMusicUseCases(deps: MusicUseCaseDeps) {
  const { store } = deps;
  const context = createMusicContext(deps);
  const library = createLibraryUseCases(deps, context);
  const playlists = createPlaylistUseCases(deps, context);
  const player = createPlayerUseCases(deps, context, { onPlayed: library.played });
  let disposed = false;

  return {
    ...library.useCases,
    ...playlists.useCases,
    ...player.useCases,

    /** Called on every change of the session; the same account again changes nothing. */
    setAccount(next: string | null): void {
      if (disposed || next === context.account()) return;
      context.enter(next);
      player.reset();
      store.setState({ ...EMPTY_MUSIC, signedIn: next !== null });
      library.reset();
      playlists.reset();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      context.leave();
      library.dispose();
      playlists.dispose();
      player.dispose();
    },
  };
}

export type MusicUseCases = ReturnType<typeof createMusicUseCases>;
