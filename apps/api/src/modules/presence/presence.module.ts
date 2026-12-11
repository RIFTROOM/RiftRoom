import { Module } from '@nestjs/common';
import { PRESENCE_FACADE, type PresenceFacade } from './application/facade/presence.facade.js';
import { PresenceService } from './application/presence.service.js';
import { PresenceConnections } from './inbound/realtime/presence-connections.js';
import { PresenceInfrastructureModule } from './infrastructure/presence-infrastructure.module.js';

/**
 * The composition root of `presence` (Stage 7.4): online/offline by authenticated sockets, in Redis, with an offline
 * grace period. Imported by AppModule.forRoot together with the realtime endpoint (RIFTROOM_AUTH_HTTP=enabled).
 */
@Module({
  imports: [PresenceInfrastructureModule],
  providers: [PresenceService, PresenceConnections, { provide: PRESENCE_FACADE, inject: [PresenceService], useFactory: (service: PresenceService): PresenceFacade => service }],
  exports: [PRESENCE_FACADE],
})
export class PresenceModule {}
