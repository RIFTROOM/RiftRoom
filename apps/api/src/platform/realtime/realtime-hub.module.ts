import { Module } from '@nestjs/common';
import { RealtimeHub } from './realtime-hub.js';
import { ServerTime } from './server-time.js';

/**
 * RealtimeHub and ServerTime — one of each per application, however many modules import this (a static module).
 * Holds no connection of its own: RealtimeModule.forRoot attaches the Socket.IO server and calibrates the time. A module
 * that only publishes (auth: disconnect revoked sessions; presence: presence.changed) imports this, not the gateway.
 */
@Module({
  providers: [{ provide: ServerTime, useFactory: () => new ServerTime() }, RealtimeHub],
  exports: [RealtimeHub, ServerTime],
})
export class RealtimeHubModule {}
