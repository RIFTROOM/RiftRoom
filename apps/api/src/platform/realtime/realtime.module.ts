import { type DynamicModule, type ModuleMetadata, Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime-gateway.js';
import { RealtimeHubModule } from './realtime-hub.module.js';
import { DEFAULT_REALTIME_LIMITS, REALTIME_OPTIONS, type RealtimeLimits, type RealtimeOptions } from './realtime-limits.js';

export interface RealtimeModuleOptions {
  /**
   * Modules that provide what the handshake needs and platform/realtime does not activate itself: SESSION_VALIDATOR,
   * SESSION_COOKIE_CONFIG (the `auth` module) and REALTIME_BROKER (Redis, rule B7).
   */
  readonly imports: NonNullable<ModuleMetadata['imports']>;
  /** RIFTROOM_ALLOWED_ORIGINS. */
  readonly allowedOrigins: readonly string[];
  /** Tests shorten the timers; production uses DEFAULT_REALTIME_LIMITS. */
  readonly limits?: Partial<RealtimeLimits>;
}

/**
 * The realtime endpoint `/ws` (Stage 7). Imported by AppModule.forRoot only with RIFTROOM_AUTH_HTTP=enabled — like the
 * auth endpoints it needs PostgreSQL and Redis; without it there is no /ws and nothing of Socket.IO starts.
 */
@Module({})
export class RealtimeModule {
  static forRoot({ imports, allowedOrigins, limits = {} }: RealtimeModuleOptions): DynamicModule {
    const options: RealtimeOptions = Object.freeze({
      allowedOrigins: Object.freeze([...allowedOrigins]),
      limits: Object.freeze({ ...DEFAULT_REALTIME_LIMITS, ...limits }),
    });
    return {
      module: RealtimeModule,
      imports: [RealtimeHubModule, ...imports],
      providers: [{ provide: REALTIME_OPTIONS, useValue: options }, RealtimeGateway],
    };
  }
}
