import type { MusicStore } from './state/music-store';
import type { MusicUseCases } from './use-cases/music-use-cases';
import type { PlayerUseCases } from './use-cases/player-use-cases';

/** What the rest of the app (presentation, providers) may use from the Music module. */
export interface MusicModuleApi {
  readonly store: MusicStore;
  readonly useCases: Omit<MusicUseCases, 'dispose'>;
  /** Identity of the playback session the module is bound to (stable for the app's lifetime). */
  readonly playbackSessionId: string;
  /** The real player and library (Stage 8); null in the demo, which only has play / pause and "liked". */
  readonly player: Omit<PlayerUseCases, 'dispose'> | null;
}
