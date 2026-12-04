import { Module } from '@nestjs/common';
import { RedisReadinessProbe } from './redis-readiness.probe.js';
import { REDIS_ENV, RedisService } from './redis.service.js';
import { REDIS_READINESS_PROBE } from '../health/readiness.js';

/**
 * Explicit activation of Redis, like DatabaseModule: a Nest module that imports RedisModule gets
 * RedisService; nothing else does. AppModule does not import it, so the API start-up and /api/health run
 * without REDIS_URL and without Redis. Under B7 only platform/redis and modules/<module>/infrastructure
 * may import it.
 *
 * Static on purpose: one RedisService, one client, one connection per application however many modules
 * import it. Activation also registers the readiness probe of Redis (`GET /api/health/ready`).
 */
@Module({
  providers: [
    { provide: REDIS_ENV, useValue: process.env },
    RedisService,
    { provide: REDIS_READINESS_PROBE, useClass: RedisReadinessProbe },
  ],
  exports: [RedisService],
})
export class RedisModule {}
