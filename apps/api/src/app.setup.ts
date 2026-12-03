import type { INestApplication } from '@nestjs/common';
import type { Logger } from 'pino';
import { requestLogging } from './platform/observability/request-logging.js';

export interface AppSetupOptions {
  /** Structured logger for one record per completed request (platform/observability). */
  readonly logger: Logger;
}

/** HTTP setup shared by the real bootstrap and integration tests. */
export function configureApp(app: INestApplication, { logger }: AppSetupOptions): INestApplication {
  app.use(requestLogging(logger));
  app.setGlobalPrefix('api');
  return app;
}
