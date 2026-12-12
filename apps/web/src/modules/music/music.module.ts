import type { PlaybackControlPort } from '../playback';
import type { MusicApiPort } from './application/ports/music-api.port';
import type { MusicLibraryPort } from './application/ports/music-library.port';
import type { PlaybackSessionPort } from './application/ports/playback-session.port';
import { createControlledSession } from './application/controlled-session';
import type { MusicModuleApi } from './application/music-api';
import { createMusicStore, EMPTY_LIBRARY } from './application/state/music-store';
import { createMusicUseCases } from './application/use-cases/music-use-cases';
import { createPlayerUseCases } from './application/use-cases/player-use-cases';

export interface MusicModuleDeps {
  readonly api: MusicApiPort;
  readonly playback: PlaybackSessionPort;
}

export interface MusicModule extends MusicModuleApi {
  /**
   * Releases the module's subscriptions and drops late results. Idempotent. It does NOT dispose the
   * playback session — that belongs to the composition root, which created it.
   */
  dispose(): void;
}

/**
 * Factory of the Music module — called once by the composition root (rule F3b), outside React. It
 * receives its adapters as ports and starts loading the queue right away.
 */
export function createMusicModule({ api, playback }: MusicModuleDeps): MusicModule {
  const store = createMusicStore();
  const { dispose, ...useCases } = createMusicUseCases({ api, playback, store });
  void useCases.loadMusic();
  return { store, useCases, playbackSessionId: playback.id, player: null, dispose };
}

export interface MusicPlayerDeps {
  readonly library: MusicLibraryPort;
  /** The Playback module's commands (ADR-0004 §5); owned by the composition root. */
  readonly controls: PlaybackControlPort;
  /** The API says the session has ended: whoever owns the session reads it again. */
  readonly onSignedOut?: () => void;
}

/**
 * The same module over the real player and library (Stage 8). Empty and silent until `player.setAccount` names an
 * account — the composition root binds it to Auth.
 */
export function createMusicPlayerModule({ library, controls, onSignedOut }: MusicPlayerDeps): MusicModule {
  const store = createMusicStore(EMPTY_LIBRARY);
  const player = createPlayerUseCases({ library, controls, store, onSignedOut });
  const { dispose, ...useCases } = createMusicUseCases({
    api: { getQueue: () => Promise.resolve(store.getState().queue) },
    playback: createControlledSession(controls),
    store,
  });
  return {
    store,
    useCases: { ...useCases, toggleLike: player.toggleCurrentLike },
    playbackSessionId: controls.engineId,
    player,
    dispose() {
      dispose();
      player.dispose();
    },
  };
}
