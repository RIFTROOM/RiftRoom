import { type DynamicModule, Module } from '@nestjs/common';
import type { Logger } from 'pino';
import { AuthHttpModule } from './modules/auth/index.js';
import { HealthModule } from './platform/health/health.module.js';
import { EventLogModule } from './platform/observability/event-log.module.js';

export interface AppModuleOptions {
  /** The API's structured logger (EventLog for operational events). */
  readonly logger: Logger;
  /** RIFTROOM_AUTH_HTTP=enabled (platform/config/api-config.ts). */
  readonly authHttp: boolean;
}

/**
 * Composition root of the API: imports platform and business modules only.
 *
 * `AppModule` alone is the API without business endpoints (/api/health; the demo start). `AppModule.forRoot`
 * is what src/main.ts starts: it adds the EventLog and — only with RIFTROOM_AUTH_HTTP=enabled — the auth endpoints
 * (Stage 6.3), which activate PostgreSQL, Redis and mail. Disabled (the default), nothing of them is created, and
 * the API starts without DATABASE_URL, REDIS_URL or mail settings, exactly as before.
 */
@Module({
  imports: [HealthModule],
})
export class AppModule {
  static forRoot({ logger, authHttp }: AppModuleOptions): DynamicModule {
    return { module: AppModule, imports: [EventLogModule.forRoot(logger), ...(authHttp ? [AuthHttpModule] : [])] };
  }
}
