import { type DynamicModule, type ModuleMetadata, Module } from '@nestjs/common';
import { CatalogService } from './application/catalog.service.js';
import { LocalAudioDelivery } from './application/local-audio-delivery.service.js';
import { ProviderRegistry } from './application/provider-registry.js';
import { AudioController } from './inbound/http/audio.controller.js';
import { MusicController } from './inbound/http/music.controller.js';
import { MusicInfrastructureModule } from './infrastructure/music-infrastructure.module.js';

/**
 * The composition root of the music endpoints (Stage 8). `music` depends on no other module (ARCHITECTURE §5.3), but
 * its routes need a session: AppModule passes the modules that provide SESSION_VALIDATOR and SESSION_COOKIE_CONFIG — as
 * it does for the realtime endpoint. Imported only with RIFTROOM_AUTH_HTTP=enabled.
 */
@Module({})
export class MusicHttpModule {
  static forRoot({ imports }: { readonly imports: NonNullable<ModuleMetadata['imports']> }): DynamicModule {
    return {
      module: MusicHttpModule,
      imports: [MusicInfrastructureModule, ...imports],
      controllers: [MusicController, AudioController],
      providers: [ProviderRegistry, CatalogService, LocalAudioDelivery],
    };
  }
}
