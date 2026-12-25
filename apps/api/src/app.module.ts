import { type DynamicModule, Module } from '@nestjs/common';
import type { Logger } from 'pino';
import { AuthHttpModule, AuthRealtimeModule } from './modules/auth/index.js';
import { MusicHttpModule } from './modules/music/index.js';
import { PlaylistsHttpModule } from './modules/playlists/index.js';
import { PresenceModule } from './modules/presence/index.js';
import { HealthModule } from './platform/health/health.module.js';
import { EventLogModule } from './platform/observability/event-log.module.js';
import type { RealtimeLimits } from './platform/realtime/realtime-limits.js';
import { RealtimeModule } from './platform/realtime/realtime.module.js';

export interface AppModuleOptions {
  /** The API's structured logger (EventLog for operational events). */
  readonly logger: Logger;
  /** RIFTROOM_AUTH_HTTP=enabled (platform/config/api-config.ts). */
  readonly authHttp: boolean;
  /** RIFTROOM_ALLOWED_ORIGINS: who may open the realtime socket (Stage 7.1). Default: nobody. */
  readonly allowedOrigins?: readonly string[];
  /** Tests only: shorter realtime timers. */
  readonly realtimeLimits?: Partial<RealtimeLimits>;
}

/**
 * Composition root of the API: imports platform and business modules only.
 *
 * `AppModule` alone is the API without business endpoints (/api/health; the demo start). `AppModule.forRoot`
 * is what src/main.ts starts: it adds the EventLog and — only with RIFTROOM_AUTH_HTTP=enabled — the auth endpoints
 * (Stage 6.3), which activate PostgreSQL, Redis and mail. Disabled (the default), nothing of them is created, and
 * the API starts without DATABASE_URL, REDIS_URL or mail settings, exactly as before.
 *
 * The realtime endpoint `/ws` (Stage 7) comes with the same opt-in: it authenticates sockets with the auth module's
 * sessions and runs on Redis, and with it presence (Stage 7.4). Disabled, nothing of Socket.IO or presence is created.
 *
 * The music endpoints (Stage 8) and the playlists come with it too: they are private to signed-in accounts. Their session
 * check is the auth module's, passed in because neither module may depend on `auth` (ARCHITECTURE §5.3).
 */
@Module({
  imports: [HealthModule],
})
export class AppModule {
  static forRoot({ logger, authHttp, allowedOrigins = [], realtimeLimits }: AppModuleOptions): DynamicModule {
    const realtime = RealtimeModule.forRoot({ imports: [AuthRealtimeModule], allowedOrigins, ...(realtimeLimits ? { limits: realtimeLimits } : {}) });
    const session = { imports: [AuthHttpModule] };
    const business = [AuthHttpModule, realtime, PresenceModule, MusicHttpModule.forRoot(session), PlaylistsHttpModule.forRoot(session)];
    return { module: AppModule, imports: [EventLogModule.forRoot(logger), ...(authHttp ? business : [])] };
  }
}
