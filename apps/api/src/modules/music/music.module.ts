import { Module } from '@nestjs/common';
import { CatalogService } from './application/catalog.service.js';
import { MUSIC_FACADE, type MusicFacade } from './application/facade/music.facade.js';
import { MusicFacadeService } from './application/facade/music-facade.service.js';
import { ProviderRegistry } from './application/provider-registry.js';
import { MusicInfrastructureModule } from './infrastructure/music-infrastructure.module.js';

/** The catalogue for other modules: exports only the facade. Its first consumer is `playlists`. */
@Module({
  imports: [MusicInfrastructureModule],
  providers: [
    ProviderRegistry,
    CatalogService,
    MusicFacadeService,
    { provide: MUSIC_FACADE, inject: [MusicFacadeService], useFactory: (facade: MusicFacadeService): MusicFacade => facade },
  ],
  exports: [MUSIC_FACADE],
})
export class MusicModule {}
