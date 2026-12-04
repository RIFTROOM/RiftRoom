import type { INestApplication } from '@nestjs/common';
import type { Logger } from 'pino';
import { configureHttp } from './platform/http/configure-http.js';
import { requestLogging } from './platform/observability/request-logging.js';

export interface AppSetupOptions {
  /** Structured logger: one record per completed request (platform/observability), unexpected errors (platform/http). */
  readonly logger: Logger;
  /** Origin allowlist for state-changing requests (RIFTROOM_ALLOWED_ORIGINS). Default: none. */
  readonly allowedOrigins?: readonly string[];
}

/** HTTP setup shared by the real bootstrap and integration tests. Call before `listen()`. */
export function configureApp(app: INestApplication, { logger, allowedOrigins = [] }: AppSetupOptions): INestApplication {
  // First, so that every request — also one rejected by the HTTP layer — gets its log record.
  app.use(requestLogging(logger));
  configureHttp(app, { logger, allowedOrigins });
  return app;
}
