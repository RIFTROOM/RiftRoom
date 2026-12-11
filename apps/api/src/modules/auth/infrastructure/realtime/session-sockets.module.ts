import { Module } from '@nestjs/common';
import { RealtimeHubModule } from '../../../../platform/realtime/realtime-hub.module.js';
import { SESSION_SOCKETS } from '../../application/ports/session-sockets.port.js';
import { RealtimeSessionSockets } from './realtime-session-sockets.js';

/**
 * The SessionSockets port of `auth` bound to the platform's RealtimeHub. Without the realtime endpoint (no
 * RealtimeModule.forRoot) the hub has no server and a disconnect does nothing — there are no sockets to end.
 */
@Module({
  imports: [RealtimeHubModule],
  providers: [{ provide: SESSION_SOCKETS, useClass: RealtimeSessionSockets }],
  exports: [SESSION_SOCKETS],
})
export class SessionSocketsModule {}
