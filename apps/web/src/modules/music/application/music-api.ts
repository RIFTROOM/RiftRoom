import type { MusicStore } from './state/music-store';
import type { MusicUseCases } from './use-cases/music-use-cases';

/** What the rest of the app (presentation, providers) may use from the Music module. */
export interface MusicModuleApi {
  readonly store: MusicStore;
  readonly useCases: Omit<MusicUseCases, 'dispose'>;
  /** Identity of the playback session the module is bound to (stable for the app's lifetime). */
  readonly playbackSessionId: string;
}
