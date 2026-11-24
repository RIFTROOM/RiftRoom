import { Controller, Get } from '@nestjs/common';
import { API_SERVICE_NAME, type HealthResponse } from '@riftroom/contracts';

/** Liveness of the API process. Needs no database or Redis. */
@Controller('health')
export class HealthController {
  @Get()
  check(): HealthResponse {
    return { status: 'ok', service: API_SERVICE_NAME };
  }
}
