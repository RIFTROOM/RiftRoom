import { Inject, Injectable } from '@nestjs/common';
import type { TrackDto } from '@riftroom/contracts';
import { CatalogService } from '../catalog.service.js';
import { toTrackDto } from '../track-dto.js';
import type { MusicFacade } from './music.facade.js';

@Injectable()
export class MusicFacadeService implements MusicFacade {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  async getTracks(userId: string, trackIds: readonly string[]): Promise<TrackDto[]> {
    return trackIds.length === 0 ? [] : (await this.catalog.byIds(userId, trackIds)).map(toTrackDto);
  }
}
