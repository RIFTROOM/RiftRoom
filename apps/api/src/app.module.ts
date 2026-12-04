import { Module } from '@nestjs/common';
import { HealthModule } from './platform/health/health.module.js';

/** Composition root of the API: imports platform and business modules only. */
@Module({
  imports: [HealthModule],
})
export class AppModule {}
