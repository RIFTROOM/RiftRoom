import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { READINESS_CHECK_TIMEOUT_MS } from './readiness.js';
import { READINESS_TIMEOUT, ReadinessService } from './readiness.service.js';

@Module({
  controllers: [HealthController],
  providers: [{ provide: READINESS_TIMEOUT, useValue: READINESS_CHECK_TIMEOUT_MS }, ReadinessService],
})
export class HealthModule {}
