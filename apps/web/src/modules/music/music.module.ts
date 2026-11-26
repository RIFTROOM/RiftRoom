import type { MusicApiPort } from './application/ports/music-api.port';
import type { PlaybackSessionPort } from './application/ports/playback-session.port';
import type { MusicModuleApi } from './application/music-api';
import { createMusicStore } from './application/state/music-store';
import { createMusicUseCases } from './application/use-cases/music-use-cases';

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
  return { store, useCases, playbackSessionId: playback.id, dispose };
}
