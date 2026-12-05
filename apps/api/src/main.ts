import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadApiConfig, type ApiConfig } from './platform/config/api-config.js';
import { createApiLogger } from './platform/observability/logger.js';
import { PinoNestLogger } from './platform/observability/nest-logger.js';

// Fail fast: the environment is parsed once, before the Nest application is created. An invalid value
// throws here (ApiConfigError names the key and its requirement, never the value) and the process exits
// with a non-zero code without opening a port.
const config = loadApiConfig(process.env);

async function bootstrap({ port, allowedOrigins, authHttp }: ApiConfig): Promise<void> {
  // JSON logs on stdout: Nest's own messages and one record per completed request.
  const logger = createApiLogger();
  const app = await NestFactory.create(AppModule.forRoot({ logger, authHttp }), { logger: new PinoNestLogger(logger) });
  configureApp(app, { logger, allowedOrigins });
  app.enableShutdownHooks();
  await app.listen(port);
}

void bootstrap(config);
