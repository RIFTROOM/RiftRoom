import { Inject, Injectable } from '@nestjs/common';
import type { ReadinessProbe } from '../health/readiness.js';
import { RedisService } from './redis.service.js';

/** Readiness of Redis: one PING on the application's own client, bounded by its command timeout. */
@Injectable()
export class RedisReadinessProbe implements ReadinessProbe {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async check(): Promise<void> {
    if ((await this.redis.client.ping()) !== 'PONG') throw new Error('unexpected PING reply');
  }
}
