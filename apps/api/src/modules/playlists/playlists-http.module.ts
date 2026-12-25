import { type DynamicModule, type ModuleMetadata, Module } from '@nestjs/common';
import { PlaylistsService } from './application/playlists.service.js';
import { PlaylistsController } from './inbound/http/playlists.controller.js';
import { PlaylistsInfrastructureModule } from './infrastructure/playlists-infrastructure.module.js';

/**
 * The composition root of the playlist endpoints. Like MusicHttpModule it gets the session check from AppModule: the
 * module itself depends on `music` alone (ARCHITECTURE §5.3). Imported only with RIFTROOM_AUTH_HTTP=enabled.
 */
@Module({})
export class PlaylistsHttpModule {
  static forRoot({ imports }: { readonly imports: NonNullable<ModuleMetadata['imports']> }): DynamicModule {
    return {
      module: PlaylistsHttpModule,
      imports: [PlaylistsInfrastructureModule, ...imports],
      controllers: [PlaylistsController],
      providers: [PlaylistsService],
    };
  }
}
