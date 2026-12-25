import type { PlaybackControlPort, SoundPort } from '../../playback';
import type { MusicStore } from './state/music-store';
import type { MusicUseCases } from './use-cases/music-use-cases';

/** What the rest of the app (presentation, providers) may use from the Music module. */
export interface MusicModuleApi {
  readonly store: MusicStore;
  readonly useCases: Omit<MusicUseCases, 'dispose'>;
  /** The state of the tab's one player; its commands go through the use cases. */
  readonly player: Pick<PlaybackControlPort, 'engineId' | 'getState' | 'subscribe'>;
  /** The equalizer, the effects and the spectrum. */
  readonly sound: SoundPort;
}
