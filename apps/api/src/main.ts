import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadApiConfig, type ApiConfig } from './platform/config/api-config.js';
import { createApiLogger } from './platform/observability/logger.js';
import { PinoNestLogger } from './platform/observability/nest-logger.js';
import { reportStartupFailure } from './platform/observability/startup-failure.js';

// Fail fast: the environment is parsed once, before the Nest application is created. An invalid value
// throws here (ApiConfigError names the key and its requirement, never the value) and the process exits
// with a non-zero code without opening a port.
const config = loadApiConfig(process.env);

async function bootstrap({ port, allowedOrigins, authHttp }: ApiConfig): Promise<void> {
  // JSON logs on stdout: Nest's own messages and one record per completed request.
  const logger = createApiLogger();
  // Settings that only an activated module reads (the mail settings of RIFTROOM_AUTH_HTTP=enabled) fail while the
  // application is created. abortOnError: false lets that error reach this catch, which logs the keys (never a
  // value) and exits with 1 — as Nest's own teardown would, without opening a port.
  let app;
  try {
    app = await NestFactory.create(AppModule.forRoot({ logger, authHttp, allowedOrigins }), { logger: new PinoNestLogger(logger), abortOnError: false });
  } catch (error) {
    reportStartupFailure(logger, error);
    return process.exit(1);
  }
  configureApp(app, { logger, allowedOrigins });
  app.enableShutdownHooks();
  await app.listen(port);
}

void bootstrap(config);
