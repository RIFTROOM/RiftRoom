import { Controller, Get, Header, HttpStatus, Inject, Res } from '@nestjs/common';
import { API_SERVICE_NAME, type HealthResponse, type ReadinessResponse } from '@riftroom/contracts';
import { ReadinessService } from './readiness.service.js';

/** The part of the HTTP response the readiness route sets (the Express response, structurally). */
interface StatusResponse {
  status(code: number): unknown;
}

/**
 * - `GET /api/health` — liveness of the API process. Needs no database or Redis; unchanged.
 * - `GET /api/health/ready` — readiness: 200 when PostgreSQL and Redis both answer, otherwise 503. Knows
 *   neither Prisma nor ioredis: the checks come from ReadinessService.
 */
@Controller('health')
export class HealthController {
  constructor(@Inject(ReadinessService) private readonly readiness: ReadinessService) {}

  @Get()
  check(): HealthResponse {
    return { status: 'ok', service: API_SERVICE_NAME };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready(@Res({ passthrough: true }) response: StatusResponse): Promise<ReadinessResponse> {
    const result = await this.readiness.check();
    response.status(result.status === 'ready' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
