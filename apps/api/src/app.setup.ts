import type { INestApplication } from '@nestjs/common';

/** HTTP setup shared by the real bootstrap and integration tests. */
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('api');
  return app;
}
