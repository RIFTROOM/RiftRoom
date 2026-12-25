import { Module } from '@nestjs/common';
import { UnitOfWorkModule } from '../../../platform/database/unit-of-work.module.js';
import { RuntimeModule } from '../../../platform/runtime/runtime.module.js';
import { MusicModule } from '../../music/index.js';
import { PLAYLIST_REPOSITORY, type PlaylistRepository } from '../application/ports/playlist-repository.port.js';
import { TRACK_CATALOG, type TrackCatalog } from '../application/ports/track-catalog.port.js';
import { TrackCatalogAdapter } from './modules/track-catalog.adapter.js';
import { PrismaPlaylistRepository } from './persistence/prisma-playlist.repository.js';

/** The adapters of `playlists`: PostgreSQL (activated here, rule B5) and the catalogue of `music`. */
@Module({
  imports: [UnitOfWorkModule, RuntimeModule, MusicModule],
  providers: [
    PrismaPlaylistRepository,
    TrackCatalogAdapter,
    { provide: PLAYLIST_REPOSITORY, inject: [PrismaPlaylistRepository], useFactory: (adapter: PrismaPlaylistRepository): PlaylistRepository => adapter },
    { provide: TRACK_CATALOG, inject: [TrackCatalogAdapter], useFactory: (adapter: TrackCatalogAdapter): TrackCatalog => adapter },
  ],
  exports: [UnitOfWorkModule, RuntimeModule, PLAYLIST_REPOSITORY, TRACK_CATALOG],
})
export class PlaylistsInfrastructureModule {}
