import type { SoundPort } from '../playback';
import type { MusicModuleApi } from './application/music-api';
import { createMusicStore } from './application/state/music-store';
import type { MusicUseCaseDeps } from './application/use-cases/context';
import { createMusicUseCases } from './application/use-cases/music-use-cases';

export interface MusicModuleDeps extends Omit<MusicUseCaseDeps, 'store'> {
  readonly sound: SoundPort;
}

export interface MusicModule extends MusicModuleApi {
  /**
   * Releases the module's subscriptions and drops late results. Idempotent. The player and its sound belong to the
   * composition root, which created them.
   */
  dispose(): void;
}

/**
 * Factory of the Music module — called once by the composition root (rule F3b), outside React. Empty and silent until
 * `useCases.setAccount` names an account: the composition root binds it to Auth.
 */
export function createMusicModule({ sound, ...deps }: MusicModuleDeps): MusicModule {
  const store = createMusicStore();
  const { dispose, ...useCases } = createMusicUseCases({ ...deps, store });
  return { store, useCases, player: deps.controls, sound, dispose };
}
