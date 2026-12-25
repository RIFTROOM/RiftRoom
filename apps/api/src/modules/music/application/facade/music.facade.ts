import type { TrackDto } from '@riftroom/contracts';

/** What other modules may ask of the catalogue (ARCHITECTURE §5.1). */
export interface MusicFacade {
  /** These tracks in this order, as the user sees them; unknown and unavailable ones are left out. */
  getTracks(userId: string, trackIds: readonly string[]): Promise<TrackDto[]>;
}

export const MUSIC_FACADE = Symbol('MusicFacade');
