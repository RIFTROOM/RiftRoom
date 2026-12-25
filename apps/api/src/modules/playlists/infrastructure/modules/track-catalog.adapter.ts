import { Inject, Injectable } from '@nestjs/common';
import type { TrackDto } from '@riftroom/contracts';
import { MUSIC_FACADE, type MusicFacade } from '../../../music/index.js';
import type { TrackCatalog } from '../../application/ports/track-catalog.port.js';

/** TrackCatalog over the `music` module's facade (graph ARCHITECTURE §5.3: playlists → music). */
@Injectable()
export class TrackCatalogAdapter implements TrackCatalog {
  constructor(@Inject(MUSIC_FACADE) private readonly music: MusicFacade) {}

  getTracks(userId: string, trackIds: readonly string[]): Promise<TrackDto[]> {
    return this.music.getTracks(userId, trackIds);
  }
}
