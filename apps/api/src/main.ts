import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadApiConfig, type ApiConfig } from './platform/config/api-config.js';

// Fail fast: the environment is parsed once, before the Nest application is created. An invalid value
// throws here (ApiConfigError names the key and its requirement, never the value) and the process exits
// with a non-zero code without opening a port.
const config = loadApiConfig(process.env);

async function bootstrap({ port }: ApiConfig): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(port);
}

void bootstrap(config);
