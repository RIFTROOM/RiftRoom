import { Module } from '@nestjs/common';
import { RealtimeHubModule } from '../../../platform/realtime/realtime-hub.module.js';
import { RedisModule } from '../../../platform/redis/redis.module.js';
import { PRESENCE_AUDIENCE } from '../application/ports/presence-audience.port.js';
import { PRESENCE_NOTIFIER } from '../application/ports/presence-notifier.port.js';
import { PRESENCE_STORE } from '../application/ports/presence-store.port.js';
import { PRESENCE_POLICY, PRESENCE_TIME } from '../application/ports/presence-time.port.js';
import { DEFAULT_PRESENCE_POLICY } from '../domain/presence.js';
import { NoAudienceYet, RealtimePresenceNotifier, ServerPresenceTime } from './realtime/realtime-presence.js';
import { RedisPresenceStore } from './redis/redis-presence-store.js';

/** The adapters of `presence`: Redis (activated here, rule B7), the realtime hub and room time, the audience. */
@Module({
  imports: [RedisModule, RealtimeHubModule],
  providers: [
    { provide: PRESENCE_STORE, useClass: RedisPresenceStore },
    { provide: PRESENCE_NOTIFIER, useClass: RealtimePresenceNotifier },
    { provide: PRESENCE_TIME, useClass: ServerPresenceTime },
    { provide: PRESENCE_AUDIENCE, useClass: NoAudienceYet },
    { provide: PRESENCE_POLICY, useValue: DEFAULT_PRESENCE_POLICY },
  ],
  exports: [PRESENCE_STORE, PRESENCE_NOTIFIER, PRESENCE_TIME, PRESENCE_AUDIENCE, PRESENCE_POLICY, RealtimeHubModule],
})
export class PresenceInfrastructureModule {}
